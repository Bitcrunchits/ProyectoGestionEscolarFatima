import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  alumno,
  bloqueContenido,
  columnaNota,
  columnaSaber,
  comisionSaber,
  evidenciaSaber,
  legajo,
  matricula,
  programaAnual,
  programaBloque,
  registroNota,
  registroNotaRevision,
  saber,
  seguimientoSaber,
  tema,
  temaSaber,
  unidad,
  valorNota,
} from '../../db/schema';
import { traducirErrorPg } from '../../common/db-errors';
import { hoyISO } from '../../common/fechas';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';
import { SaberesService } from '../saberes/saberes.service';
import { SeguimientoService } from '../saberes/seguimiento.service';
import type { EstadoSeguimiento } from '../saberes/saberes.dto';
import { tipoValorDe, type ActualizarColumna, type CrearColumna, type GuardarCelda } from './registros.dto';

/** Tipo del cliente dentro de una transacción Drizzle (mismos builders). */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Cliente = Database | Tx;

/**
 * Registros: la planilla de evaluación (DER §4; T1 de registros-matriz).
 * Columnas de evaluación por comisión — encabezado, fecha, bloque del
 * programa (CB1) y tags de saberes (columna_saber) — y la matriz de filas
 * (matrículas vigentes) × columnas con valor por celda y estado por saber
 * taggeado. La nota NUNCA toca los saberes (decisión del usuario «siempre
 * manual», L2): las marcas se guardan como evidencias que actualizan el
 * seguimiento vigente (integración con la feature existente, S3/S5).
 *
 * Identificador estable de columna — esquema: secuencia institucional
 * 'E' + 4 dígitos con ceros (E0001, E0002, …) = max(sufijo numérico
 * existente) + 1, mismo criterio que los saberes (S000x). La restricción
 * columna_nota_comision_identificador_uq es por comisión, pero la
 * secuencia es global como la de los saberes para que el identificador sea
 * estable en toda la institución (sobrevive reimportaciones, DER §4).
 */
@Injectable()
export class RegistrosService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly curso: CursoService,
    private readonly saberes: SaberesService,
    private readonly seguimiento: SeguimientoService,
  ) {}

  /* ── S1: columnas de evaluación ────────────────────────────────────── */

  /**
   * S1 (L1/CB1): alta de columna de evaluación de la comisión. Solo el
   * docente con asignación vigente (403 'No dictás esta comisión', sin
   * bypass de rol). Validaciones ANTES de escribir (misma pauta que las
   * clases): programaBloqueId habilitado en el programa anual de la
   * materia+año de la comisión (ADR 0011) → 422; cada saberId ∈ catálogo
   * auto-provisionado de la comisión → 422 listando ofensores. El
   * identificador 'E000x' y el orden (máx + 1 de la comisión) los propone
   * el servicio; tipo/escala por defecto numéricos 1-10.
   */
  async crearColumna(
    usuario: UsuarioAutenticado,
    comisionId: number,
    data: CrearColumna,
  ): Promise<ColumnaVista> {
    const com = await this.curso.comisionO404(comisionId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    await this.exigirBloqueDelPrograma(comisionId, data.programaBloqueId);
    await this.asegurarYSaberIdsValidos(comisionId, data.saberIds);

    try {
      return await this.db.transaction(async (tx) => {
        const identificador = await this.siguienteIdentificador(tx);
        const [fila] = await tx
          .insert(columnaNota)
          .values({
            comisionId,
            divisionId: com.divisionId,
            identificadorEstable: identificador,
            encabezado: data.encabezado,
            tipoDato: 'numerico',
            escala: '1-10',
            orden: await this.siguienteOrden(tx, comisionId),
            fecha: data.fecha,
            hora: data.hora ?? null,
            programaBloqueId: data.programaBloqueId,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const columna = fila as typeof columnaNota.$inferSelect;
        const tags = await this.reemplazarTags(tx, columna.id, data.saberIds);
        const contenidos = await this.contenidosDeColumnas(tx, [columna.id]);
        return this.aColumnaVista(
          columna,
          tags,
          await this.bloqueDe(columna.programaBloqueId),
          contenidos.get(columna.id) ?? { unidades: [], temas: [] },
        );
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S1: columnas de la comisión con sus tags de saberes (comisionSaberId +
   * identificador + texto) y su bloque (código+nombre, CB1). Lectura para
   * el docente de la comisión o Preceptoría (ADR 0008).
   */
  async listarColumnas(usuario: UsuarioAutenticado, comisionId: number): Promise<ColumnaVista[]> {
    await this.curso.comisionO404(comisionId);
    await this.curso.exigirLecturaComision(usuario, comisionId);
    return this.columnasDeComision(this.db, comisionId);
  }

  /**
   * S1 (DER §4 «flexibilidad exigida»): edición de la columna — encabezado,
   * fecha, bloque y/o tags; saberIds presente reemplaza columna_saber por
   * completo. Solo el docente de la comisión de la columna; mismas
   * validaciones que el alta. El identificador estable no se toca.
   */
  async actualizarColumna(
    usuario: UsuarioAutenticado,
    columnaId: number,
    data: ActualizarColumna,
  ): Promise<ColumnaVista> {
    const columna = await this.columnaO404(columnaId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, columna.comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    if (data.programaBloqueId !== undefined) {
      await this.exigirBloqueDelPrograma(columna.comisionId, data.programaBloqueId);
    }
    if (data.saberIds !== undefined) {
      await this.asegurarYSaberIdsValidos(columna.comisionId, data.saberIds);
    }

    try {
      return await this.db.transaction(async (tx) => {
        const ahora = new Date();
        const cambios: Partial<typeof columnaNota.$inferInsert> = { updatedAt: ahora };
        if (data.encabezado !== undefined) cambios.encabezado = data.encabezado;
        if (data.fecha !== undefined) cambios.fecha = data.fecha;
        // S4: hora null explícito limpia la hora de la columna.
        if (data.hora !== undefined) cambios.hora = data.hora;
        if (data.programaBloqueId !== undefined) {
          cambios.programaBloqueId = data.programaBloqueId;
        }
        const [actualizada] = await tx
          .update(columnaNota)
          .set(cambios)
          .where(eq(columnaNota.id, columnaId))
          .returning();
        const fila = actualizada as typeof columnaNota.$inferSelect;
        if (data.saberIds !== undefined) {
          await this.reemplazarTags(tx, columnaId, data.saberIds);
        }
        const tags = await this.tagsDeColumnas(tx, [columnaId]);
        const contenidos = await this.contenidosDeColumnas(tx, [columnaId]);
        return this.aColumnaVista(
          fila,
          tags.get(columnaId) ?? [],
          await this.bloqueDe(fila.programaBloqueId),
          contenidos.get(columnaId) ?? { unidades: [], temas: [] },
        );
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S1: borrado de la columna — solo el docente de la comisión. Las
   * etiquetas columna_saber son parte de la columna y se borran con ella;
   * si ya tiene registros, el FK restrict de registro_nota responde 409
   * «recurso en uso» (23503, política de borrado de ADR 0014).
   */
  async eliminarColumna(usuario: UsuarioAutenticado, columnaId: number): Promise<void> {
    const columna = await this.columnaO404(columnaId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, columna.comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }
    try {
      await this.db.transaction(async (tx) => {
        await tx.delete(columnaSaber).where(eq(columnaSaber.columnaId, columnaId));
        await tx.delete(columnaNota).where(eq(columnaNota.id, columnaId));
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /* ── S2: la matriz ───────────────────────────────────────────────── */

  /**
   * S2 (DER §4): la planilla — columnas de la comisión (orden asc) y una
   * fila por matrícula vigente HOY en la división (misma query de vigencia
   * que el libro de aula), cada celda con su valor vigente (registro_nota)
   * y el estado por saber TAGGEADO en esa columna. El estado por celda se
   * resuelve desde las evidencias: evidencia_saber origen 'registro_nota'
   * (origen_id = registro_nota.id) → seguimiento_saber de (matrícula,
   * comision_saber); la evidencia MÁS RECIENTE por (matrícula, columna,
   * saber) gana. Lectura: docente de la comisión o Preceptoría (ADR 0008).
   */
  async matriz(
    usuario: UsuarioAutenticado,
    comisionId: number,
    soloPendientes = false,
  ): Promise<MatrizRegistros> {
    const com = await this.curso.comisionO404(comisionId);
    await this.curso.exigirLecturaComision(usuario, comisionId);

    const columnas = await this.columnasDeComision(this.db, comisionId);
    const colIds = columnas.map((c) => c.id);

    const hoy = hoyISO();
    const filasMatriculas = await this.db
      .select({
        matriculaId: matricula.id,
        alumnoNombre: alumno.nombre,
        alumnoApellido: alumno.apellido,
      })
      .from(matricula)
      .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
      .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
      .where(
        and(
          eq(matricula.divisionId, com.divisionId),
          lte(matricula.vigenciaDesde, hoy),
          or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, hoy)),
        ),
      )
      .orderBy(asc(alumno.apellido), asc(alumno.nombre), asc(matricula.id));
    const matIds = filasMatriculas.map((f) => f.matriculaId);

    // Valores vigentes por (matrícula, columna) — registro_nota_vigente_uq.
    const valorPorCelda = new Map<string, { valor: string; tipoValor: string }>();
    if (colIds.length > 0 && matIds.length > 0) {
      const vigentes = await this.db
        .select({
          matriculaId: registroNota.matriculaId,
          columnaId: registroNota.columnaId,
          valor: registroNota.valor,
          tipoValor: registroNota.tipoValor,
        })
        .from(registroNota)
        .where(
          and(
            eq(registroNota.vigente, true),
            inArray(registroNota.columnaId, colIds),
            inArray(registroNota.matriculaId, matIds),
          ),
        );
      for (const r of vigentes) {
        valorPorCelda.set(`${String(r.matriculaId)}:${String(r.columnaId)}`, {
          valor: r.valor,
          tipoValor: r.tipoValor,
        });
      }
    }

    // Estados por saber y celda: la evidencia 'registro_nota' más reciente
    // por (matrícula, columna, comision_saber); el estado vive en el
    // seguimiento_saber que la evidencia referencia (seguimiento_id).
    const estadoPorSaberCelda = new Map<
      string,
      { estado: EstadoSeguimiento; fecha: Date; registroId: number }
    >();
    if (colIds.length > 0 && matIds.length > 0) {
      const filasEvid = await this.db
        .select({
          columnaId: registroNota.columnaId,
          matriculaId: seguimientoSaber.matriculaId,
          comisionSaberId: seguimientoSaber.comisionSaberId,
          estado: seguimientoSaber.estado,
          fecha: evidenciaSaber.fecha,
          registroId: registroNota.id,
        })
        .from(evidenciaSaber)
        .innerJoin(seguimientoSaber, eq(evidenciaSaber.seguimientoId, seguimientoSaber.id))
        .innerJoin(registroNota, eq(evidenciaSaber.origenId, registroNota.id))
        .where(
          and(
            eq(evidenciaSaber.origenTipo, 'registro_nota'),
            inArray(registroNota.columnaId, colIds),
            inArray(seguimientoSaber.matriculaId, matIds),
          ),
        );
      for (const f of filasEvid) {
        const clave = `${String(f.matriculaId)}:${String(f.columnaId)}:${String(f.comisionSaberId)}`;
        // El registro_nota más reciente (id mayor) es la marca más nueva de
        // esa celda: cada guardado crea un registro nuevo (revisión).
        const previo = estadoPorSaberCelda.get(clave);
        if (previo === undefined || f.registroId > previo.registroId) {
          estadoPorSaberCelda.set(clave, {
            estado: f.estado,
            fecha: f.fecha,
            registroId: f.registroId,
          });
        }
      }
    }

    return {
      comisionId,
      columnas,
      filas: filasMatriculas.map((f) => ({
        matriculaId: f.matriculaId,
        alumno: { nombre: f.alumnoNombre, apellido: f.alumnoApellido },
        celdas: columnas.map((c) => {
          const valor = valorPorCelda.get(`${String(f.matriculaId)}:${String(c.id)}`);
          // S4: etiqueta visible por saber (identificador + texto) para los
          // chips de la web; con soloPendientes quedan solo los adeudados
          // (estado !== 'apropiado') — el filtrado por alumno que pide el
          // documento para recuperatorios («1.4»).
          const saberes = c.saberes.map((s) => {
            const estado = estadoPorSaberCelda.get(
              `${String(f.matriculaId)}:${String(c.id)}:${String(s.comisionSaberId)}`,
            );
            return {
              comisionSaberId: s.comisionSaberId,
              identificadorEstable: s.identificadorEstable,
              texto: s.texto,
              estado: (estado?.estado ?? 'sin_evaluar') as EstadoSeguimiento,
              fecha: estado?.fecha ?? null,
            };
          });
          return {
            columnaId: c.id,
            valor: valor?.valor ?? null,
            tipoValor: valor?.tipoValor ?? null,
            saberes: soloPendientes
              ? saberes.filter((s) => s.estado !== 'apropiado')
              : saberes,
          };
        }),
      })),
    };
  }

  /**
   * S3 (L2 «siempre manual» + S2 de R2.1.1): guardado de UNA celda — valor
   * vigente por (matrícula, columna) + marcas manuales por saber taggeado.
   * Validaciones ANTES de escribir: matrícula vigente HOY en la división de
   * la comisión (inv. 7) → 422; columna de la comisión → 422; cada marca ∈
   * tags de la columna → 422 listando ofensores (un saber sin tag no puede
   * marcarse acá, L1); valor ∈ catálogo valor_nota ACTIVO → 400. Efecto en
   * UNA transacción:
   * - el valor vigente anterior pasa a historial (vigente=false) con su
   *   fila de revisión preservando el valor (registro_nota_revision) y se
   *   inserta el nuevo vigente (registro_nota_vigente_uq);
   * - cada marca de saber transiciona el seguimiento vigente de (matrícula,
   *   comision_saber) reutilizando la lógica de seguimiento.service
   *   (historial + evidencia origen 'registro_nota' apuntando al
   *   registro_nota nuevo, resultado = el valor guardado);
   * - S4 («Acreditar tema completo»): acreditarTema valida que el tema sea
   *   alcanzable desde los saberes taggeados (algún tag vinculado al tema
   *   vía tema_saber, 422 si no) y aplica el estado a TODOS los tags de
   *   ese tema (una transición cada uno, misma transacción; las marcas
   *   manuales de esos mismos saberes se descartan para no duplicar).
   * Si saberes se omite, solo se guarda la nota (L2).
   */
  async guardarCelda(
    usuario: UsuarioAutenticado,
    comisionId: number,
    data: GuardarCelda,
  ): Promise<CeldaGuardada> {
    const com = await this.curso.comisionO404(comisionId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    try {
      return await this.db.transaction(async (tx) => {
        await this.exigirMatriculaVigente(tx, com.divisionId, data.matriculaId);

        const [col] = await tx
          .select({ id: columnaNota.id })
          .from(columnaNota)
          .where(and(eq(columnaNota.id, data.columnaId), eq(columnaNota.comisionId, comisionId)))
          .limit(1);
        if (col === undefined) {
          throw new UnprocessableEntityException(
            `la columna ${String(data.columnaId)} no pertenece a la comisión ${String(comisionId)}`,
          );
        }

        const tags = await tx
          .select({ comisionSaberId: columnaSaber.comisionSaberId })
          .from(columnaSaber)
          .where(eq(columnaSaber.columnaId, data.columnaId));
        const tagIds = new Set(tags.map((t) => t.comisionSaberId));
        const marcas =
          data.saberes === undefined
            ? []
            : [...new Map(data.saberes.map((m) => [m.comisionSaberId, m])).values()];
        const fuera = marcas.filter((m) => !tagIds.has(m.comisionSaberId));
        if (fuera.length > 0) {
          throw new UnprocessableEntityException(
            `los saberes ${fuera.map((m) => String(m.comisionSaberId)).join(', ')} no están etiquetados en la columna ${String(data.columnaId)}`,
          );
        }

        // S4 («Acreditar tema completo», R2.1.1 «5.»): el tema debe ser
        // alcanzable desde los saberes TAGGEADOS de la columna (algún
        // saber etiquetado vinculado a ese tema vía tema_saber); 422 si no.
        // El estado se aplica a TODOS los saberes taggeados del tema (una
        // transición cada uno, misma transacción); las marcas manuales de
        // esos mismos saberes se descartan — la acreditación completa gana
        // y no se duplica la transición («Acreditación parcial» = chips).
        const saberesDelTema = new Set<number>();
        if (data.acreditarTema !== undefined) {
          const vinculados = await tx
            .select({ comisionSaberId: columnaSaber.comisionSaberId })
            .from(columnaSaber)
            .innerJoin(comisionSaber, eq(columnaSaber.comisionSaberId, comisionSaber.id))
            .innerJoin(temaSaber, eq(temaSaber.saberId, comisionSaber.saberId))
            .where(
              and(
                eq(columnaSaber.columnaId, data.columnaId),
                eq(temaSaber.temaId, data.acreditarTema.temaId),
              ),
            );
          if (vinculados.length === 0) {
            throw new UnprocessableEntityException(
              `el tema ${String(data.acreditarTema.temaId)} no se deriva de los saberes etiquetados en la columna ${String(data.columnaId)}`,
            );
          }
          for (const v of vinculados) {
            saberesDelTema.add(v.comisionSaberId);
          }
        }

        // S2 (flujo-docente R2.1.1): el valor debe ser un código ACTIVO del
        // catálogo valor_nota; 400 problem+json nombrando el ofensor.
        const [valorOk] = await tx
          .select({ id: valorNota.id })
          .from(valorNota)
          .where(and(eq(valorNota.codigo, data.valor), eq(valorNota.activo, true)))
          .limit(1);
        if (valorOk === undefined) {
          throw new BadRequestException(
            `valor '${data.valor}' no pertenece al catálogo valor_nota (o está inactivo)`,
          );
        }

        // Valor vigente por (matrícula, columna): el anterior pasa a
        // historial con su revisión (DER §4, registro_nota_vigente_uq).
        const [previa] = await tx
          .select()
          .from(registroNota)
          .where(
            and(
              eq(registroNota.matriculaId, data.matriculaId),
              eq(registroNota.columnaId, data.columnaId),
              eq(registroNota.vigente, true),
            ),
          )
          .limit(1);
        let revision = false;
        if (previa !== undefined) {
          revision = true;
          await tx
            .update(registroNota)
            .set({ vigente: false, updatedAt: new Date() })
            .where(eq(registroNota.id, previa.id));
          await tx.insert(registroNotaRevision).values({
            registroNotaId: previa.id,
            valorAnterior: previa.valor,
            autorId: usuario.id,
          });
        }

        const [nuevo] = await tx
          .insert(registroNota)
          .values({
            matriculaId: data.matriculaId,
            columnaId: data.columnaId,
            divisionId: com.divisionId,
            valor: String(data.valor),
            tipoValor: tipoValorDe(data.valor),
            vigente: true,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const registro = nuevo as typeof registroNota.$inferSelect;

        // Marcas manuales → transición del seguimiento + evidencia
        // 'registro_nota' (S3/S5: la valoración respaldada por evidencia
        // alimenta la trayectoria).
        const saberes: CeldaGuardada['saberes'] = [];
        for (const marca of marcas) {
          if (saberesDelTema.has(marca.comisionSaberId)) {
            continue; // va vía acreditarTema (sin transición duplicada)
          }
          const { seguimiento: fila, evidenciaId } = await this.seguimiento.aplicarTransicion(
            tx,
            usuario.id,
            data.matriculaId,
            marca.comisionSaberId,
            marca.estado,
            {
              origenTipo: 'registro_nota',
              origenId: registro.id,
              resultado: registro.valor,
            },
          );
          saberes.push({
            comisionSaberId: marca.comisionSaberId,
            estado: fila.estado,
            fecha: fila.fecha,
            evidenciaId,
          });
        }

        // S4: acreditación del tema completo — TODOS los saberes taggeados
        // vinculados al tema, misma transacción y misma evidencia de origen.
        if (data.acreditarTema !== undefined) {
          for (const comisionSaberId of [...saberesDelTema]) {
            const { seguimiento: fila, evidenciaId } = await this.seguimiento.aplicarTransicion(
              tx,
              usuario.id,
              data.matriculaId,
              comisionSaberId,
              data.acreditarTema.estado,
              {
                origenTipo: 'registro_nota',
                origenId: registro.id,
                resultado: registro.valor,
              },
            );
            saberes.push({
              comisionSaberId,
              estado: fila.estado,
              fecha: fila.fecha,
              evidenciaId,
            });
          }
        }

        return {
          columnaId: registro.columnaId,
          matriculaId: registro.matriculaId,
          registroId: registro.id,
          valor: registro.valor,
          tipoValor: registro.tipoValor,
          revision,
          saberes,
        };
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /* ── Helpers ──────────────────────────────────────────────────────── */

  /** Columna existente o 404 problem+json. */
  private async columnaO404(columnaId: number): Promise<typeof columnaNota.$inferSelect> {
    const [col] = await this.db
      .select()
      .from(columnaNota)
      .where(eq(columnaNota.id, columnaId))
      .limit(1);
    if (col === undefined) {
      throw new NotFoundException(`columna ${String(columnaId)} no encontrada`);
    }
    return col;
  }

  /**
   * CB1 (S3 de config-materias-ajustes): el bloque debe estar habilitado en
   * el programa anual de la materia+DIVISIÓN de la comisión; 422 con el
   * mensaje estándar si no.
   */
  private async exigirBloqueDelPrograma(comisionId: number, programaBloqueId: number): Promise<void> {
    const ctx = await this.curso.contextoComision(comisionId);
    const [habilitado] = await this.db
      .select({ id: programaBloque.id })
      .from(programaBloque)
      .innerJoin(programaAnual, eq(programaBloque.programaAnualId, programaAnual.id))
      .where(
        and(
          eq(programaBloque.id, programaBloqueId),
          eq(programaAnual.materiaId, ctx.materiaId),
          eq(programaAnual.divisionId, ctx.divisionId),
          eq(programaAnual.cicloLectivoId, ctx.cicloLectivoId),
        ),
      )
      .limit(1);
    if (habilitado === undefined) {
      throw new UnprocessableEntityException('el bloque no pertenece al programa de la comisión');
    }
  }

  /**
   * Tags de saberes del catálogo de la comisión: asegura la provisión
   * idempotente de comision_saber (T1 de saberes) y valida que cada
   * saberId pertenezca a él; 422 listando los ofensores.
   */
  private async asegurarYSaberIdsValidos(
    comisionId: number,
    saberIds: number[] | undefined,
  ): Promise<void> {
    if (saberIds === undefined) {
      return;
    }
    await this.saberes.asegurarComisionSaber(this.db, comisionId);
    const ids = [...new Set(saberIds)];
    const validos = await this.db
      .select({ id: comisionSaber.id })
      .from(comisionSaber)
      .where(and(inArray(comisionSaber.id, ids), eq(comisionSaber.comisionId, comisionId)));
    const validosIds = new Set(validos.map((v) => v.id));
    const fuera = ids.filter((id) => !validosIds.has(id));
    if (fuera.length > 0) {
      throw new UnprocessableEntityException(
        `los saberes ${fuera.join(', ')} no pertenecen al catálogo de la comisión ${String(comisionId)}`,
      );
    }
  }

  /** Identificador estable siguiente: 'E' + max sufijo numérico + 1. */
  private async siguienteIdentificador(cliente: Cliente): Promise<string> {
    const [fila] = await cliente
      .select({
        maximo: sql<
          number | null
        >`max(substring(${columnaNota.identificadorEstable} from 2)::int)`,
      })
      .from(columnaNota)
      .where(sql`${columnaNota.identificadorEstable} ~ '^E[0-9]+$'`);
    const siguiente = (fila?.maximo ?? 0) + 1;
    return `E${String(siguiente).padStart(4, '0')}`;
  }

  /** Orden siguiente de la comisión: máx. existente + 1 (DER §4). */
  private async siguienteOrden(cliente: Cliente, comisionId: number): Promise<number> {
    const [fila] = await cliente
      .select({ maximo: sql<number | null>`max(${columnaNota.orden})` })
      .from(columnaNota)
      .where(eq(columnaNota.comisionId, comisionId));
    return (fila?.maximo ?? 0) + 1;
  }

  /** Bloque (código+nombre, CB1) del programa_bloque declarado. */
  private async bloqueDe(
    programaBloqueId: number,
  ): Promise<{ codigo: string; nombre: string } | null> {
    const [b] = await this.db
      .select({ codigo: bloqueContenido.codigo, nombre: bloqueContenido.nombre })
      .from(programaBloque)
      .innerJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .where(eq(programaBloque.id, programaBloqueId))
      .limit(1);
    return b ?? null;
  }

  /** Columnas de la comisión (orden asc) con tags y bloque, en dos queries. */
  private async columnasDeComision(
    cliente: Cliente,
    comisionId: number,
  ): Promise<ColumnaVista[]> {
    const filas = await cliente
      .select({
        columna: columnaNota,
        bloqueCodigo: bloqueContenido.codigo,
        bloqueNombre: bloqueContenido.nombre,
      })
      .from(columnaNota)
      .leftJoin(programaBloque, eq(columnaNota.programaBloqueId, programaBloque.id))
      .leftJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .where(eq(columnaNota.comisionId, comisionId))
      .orderBy(asc(columnaNota.orden), asc(columnaNota.id));
    if (filas.length === 0) {
      return [];
    }
    const columnaIds = filas.map((f) => f.columna.id);
    const tags = await this.tagsDeColumnas(cliente, columnaIds);
    const contenidos = await this.contenidosDeColumnas(cliente, columnaIds);
    return filas.map((f) =>
      this.aColumnaVista(
        f.columna,
        tags.get(f.columna.id) ?? [],
        f.bloqueCodigo === null
          ? null
          : { codigo: f.bloqueCodigo, nombre: f.bloqueNombre ?? '' },
        contenidos.get(f.columna.id) ?? { unidades: [], temas: [] },
      ),
    );
  }

  /** Tags columna_saber de un lote de columnas en UNA query (evita N+1). */
  private async tagsDeColumnas(
    cliente: Cliente,
    columnaIds: number[],
  ): Promise<Map<number, Array<{ comisionSaberId: number; identificadorEstable: string; texto: string }>>> {
    const porColumna = new Map<
      number,
      Array<{ comisionSaberId: number; identificadorEstable: string; texto: string }>
    >();
    if (columnaIds.length === 0) {
      return porColumna;
    }
    const filas = await cliente
      .select({
        columnaId: columnaSaber.columnaId,
        comisionSaberId: columnaSaber.comisionSaberId,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
      })
      .from(columnaSaber)
      .innerJoin(comisionSaber, eq(columnaSaber.comisionSaberId, comisionSaber.id))
      .innerJoin(saber, eq(comisionSaber.saberId, saber.id))
      .where(inArray(columnaSaber.columnaId, columnaIds))
      .orderBy(asc(columnaSaber.id));
    for (const f of filas) {
      const lista = porColumna.get(f.columnaId) ?? [];
      lista.push({
        comisionSaberId: f.comisionSaberId,
        identificadorEstable: f.identificadorEstable,
        texto: f.texto,
      });
      porColumna.set(f.columnaId, lista);
    }
    return porColumna;
  }

  /** Reemplaza las etiquetas columna_saber por completo (misma semántica
   * que los temas de la clase). */
  private async reemplazarTags(
    cliente: Cliente,
    columnaId: number,
    saberIds: number[] | undefined,
  ): Promise<Array<{ comisionSaberId: number; identificadorEstable: string; texto: string }>> {
    await cliente.delete(columnaSaber).where(eq(columnaSaber.columnaId, columnaId));
    const ids = [...new Set(saberIds ?? [])];
    if (ids.length === 0) {
      return [];
    }
    await cliente
      .insert(columnaSaber)
      .values(ids.map((comisionSaberId) => ({ columnaId, comisionSaberId })));
    const tags = await this.tagsDeColumnas(cliente, [columnaId]);
    return tags.get(columnaId) ?? [];
  }

  /**
   * S4 (R2.1.1 «1.4»): unidades y TEMAS evaluados por la columna — texto
   * visible, no códigos — derivados de los saberes TAGGEADOS vía tema_saber
   * (distintos por columna). Una query por lote evita N+1; sin tags → []
   * (los temas solo derivan de los saberes que la columna evalúa).
   */
  private async contenidosDeColumnas(
    cliente: Cliente,
    columnaIds: number[],
  ): Promise<Map<number, ContenidosColumna>> {
    const porColumna = new Map<number, ContenidosColumna>();
    if (columnaIds.length === 0) {
      return porColumna;
    }
    const filas = await cliente
      .select({
        columnaId: columnaSaber.columnaId,
        unidadId: unidad.id,
        unidadNombre: unidad.nombre,
        unidadOrden: unidad.orden,
        temaId: tema.id,
        temaNombre: tema.nombre,
        temaOrden: tema.orden,
      })
      .from(columnaSaber)
      .innerJoin(comisionSaber, eq(columnaSaber.comisionSaberId, comisionSaber.id))
      .innerJoin(temaSaber, eq(temaSaber.saberId, comisionSaber.saberId))
      .innerJoin(tema, eq(temaSaber.temaId, tema.id))
      .innerJoin(unidad, eq(tema.unidadId, unidad.id))
      .where(inArray(columnaSaber.columnaId, columnaIds))
      .orderBy(asc(unidad.orden), asc(unidad.id), asc(tema.orden), asc(tema.id));
    for (const f of filas) {
      const contenidos = porColumna.get(f.columnaId) ?? { unidades: [], temas: [] };
      if (!contenidos.unidades.some((u) => u.id === f.unidadId)) {
        contenidos.unidades.push({ id: f.unidadId, nombre: f.unidadNombre });
      }
      if (!contenidos.temas.some((t) => t.id === f.temaId)) {
        contenidos.temas.push({ id: f.temaId, nombre: f.temaNombre, unidadId: f.unidadId });
      }
      porColumna.set(f.columnaId, contenidos);
    }
    return porColumna;
  }

  private aColumnaVista(
    columna: typeof columnaNota.$inferSelect,
    saberes: Array<{ comisionSaberId: number; identificadorEstable: string; texto: string }>,
    bloque: { codigo: string; nombre: string } | null,
    contenidos: ContenidosColumna,
  ): ColumnaVista {
    return {
      id: columna.id,
      comisionId: columna.comisionId,
      identificadorEstable: columna.identificadorEstable,
      encabezado: columna.encabezado,
      fecha: columna.fecha,
      hora: columna.hora,
      programaBloqueId: columna.programaBloqueId,
      bloque,
      orden: columna.orden,
      // S4: unidades/temas derivados de los saberes taggeados (texto
      // visible para la planilla y el botón «Acreditar tema completo»).
      unidades: contenidos.unidades,
      temas: contenidos.temas,
      saberes,
    };
  }

  /**
   * Matrícula vigente HOY en la división de la comisión (pauta de inv. 7,
   * misma query que asistencia/seguimiento); 422 nombrando a la ofensora.
   */
  private async exigirMatriculaVigente(
    cliente: Cliente,
    divisionId: number,
    matriculaId: number,
  ): Promise<void> {
    const hoy = hoyISO();
    const [vigente] = await cliente
      .select({ id: matricula.id })
      .from(matricula)
      .where(
        and(
          eq(matricula.id, matriculaId),
          eq(matricula.divisionId, divisionId),
          lte(matricula.vigenciaDesde, hoy),
          or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, hoy)),
        ),
      )
      .limit(1);
    if (vigente === undefined) {
      throw new UnprocessableEntityException(
        `la matrícula ${String(matriculaId)} no pertenece a la división de la comisión o no está vigente hoy`,
      );
    }
  }
}

/** Unidad/tema evaluados por una columna (S4): texto visible, no códigos. */
export interface ContenidosColumna {
  /** Unidades DISTINCTAS de los temas derivados de los saberes taggeados. */
  unidades: Array<{ id: number; nombre: string }>;
  /** Temas DISTINCTOS derivados de los vínculos tema_saber de los tags. */
  temas: Array<{ id: number; nombre: string; unidadId: number }>;
}

/** S1 (L1/CB1): columna de evaluación tal como se ve en la planilla. */
export interface ColumnaVista {
  id: number;
  comisionId: number;
  identificadorEstable: string;
  encabezado: string;
  fecha: string;
  /** S4: hora del examen 'HH:MM' (null = sin hora). */
  hora: string | null;
  programaBloqueId: number;
  bloque: { codigo: string; nombre: string } | null;
  orden: number;
  /** S4: unidades y temas evaluados, derivados de los saberes taggeados. */
  unidades: Array<{ id: number; nombre: string }>;
  temas: Array<{ id: number; nombre: string; unidadId: number }>;
  /** Tags de saberes (columna_saber → comision_saber → saber). */
  saberes: Array<{
    comisionSaberId: number;
    identificadorEstable: string;
    texto: string;
  }>;
}

/** S2 (DER §4): la planilla — columnas × filas de matrículas vigentes. */
export interface MatrizRegistros {
  comisionId: number;
  columnas: ColumnaVista[];
  filas: Array<{
    matriculaId: number;
    alumno: { nombre: string; apellido: string };
    celdas: Array<{
      columnaId: number;
      valor: string | null;
      tipoValor: string | null;
      /** Estado por saber TAGGEADO en la columna (S2: manual, L2) con su
       * etiqueta visible (S4); con ?soloPendientes solo los adeudados. */
      saberes: Array<{
        comisionSaberId: number;
        identificadorEstable: string;
        texto: string;
        estado: EstadoSeguimiento;
        fecha: Date | null;
      }>;
    }>;
  }>;
}

/** S3: la celda guardada — valor vigente + marcas aplicadas. */
export interface CeldaGuardada {
  columnaId: number;
  matriculaId: number;
  registroId: number;
  /** Código del catálogo valor_nota guardado (S2 de R2.1.1: NE, B, MB, OP,
   * AUS, 7-10, AP, EXE, LIB…). */
  valor: string;
  tipoValor: string;
  /** true si había un valor previo (se creó la fila de revisión). */
  revision: boolean;
  saberes: Array<{
    comisionSaberId: number;
    estado: EstadoSeguimiento;
    fecha: Date;
    evidenciaId: number | null;
  }>;
}
