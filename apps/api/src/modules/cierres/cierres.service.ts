import {
  BadRequestException,
  ConflictException,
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
  auditLog,
  cicloLectivo,
  comision,
  comisionSaber,
  corteInforme,
  division,
  curso,
  cicloFormativo,
  turno,
  informeSaber,
  informeTrayectoria,
  informeVersion,
  legajo,
  materia,
  matricula,
  saber,
  saberRequeridoCorte,
  seguimientoSaber,
  usuario as usuarioTabla,
  valorNota,
} from '../../db/schema';
import { traducirErrorPg } from '../../common/db-errors';
import { hoyISO } from '../../common/fechas';
import { ROLES } from '@fatima/shared';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';
import { EstructuraService } from '../estructura/estructura.service';
import { SaberesService } from '../saberes/saberes.service';
import type { ExigidosCorte, InformePatch, TipoCorte } from './cierres.dto';

/** Cliente Drizzle dentro o fuera de una transacción (mismos builders). */
type Cliente = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * T4 (S5 de flujo-docente-r211, «1.5 Preparar los cierres» + «CIERRES DE
 * INFORMES Y CUATRIMESTRES»): instancias de corte configurables por
 * Preceptoría (4 sembradas + la 5.ª «período complementario», L2), saberes
 * exigidos por corte a cargo del DOCENTE (S3/L2), borrador del corte para
 * todo el curso, confirmación y «PASAR NOTAS A INFORMES DE PRECEPTORÍA»
 * (registro de Preceptoría con auditoría de ediciones).
 *
 * Reglas del documento (tabla «Los cuatro informes del año»):
 * - informe cualitativo (conceptual): valoración B/MB/O/ENC; «En curso»
 *   cuando queda pendiente ≥1 saber COMÚN o PRIORITARIO exigido;
 * - cierre con nota (cuatrimestral/final): nota 7-10 (catálogo valor_nota
 *   activo con equivalencia 7-10, o ENC/AUS como opción institucional);
 *   «En curso» cuando queda pendiente ≥1 saber PRIORITARIO exigido — los
 *   comunes pendientes siguen visibles en el seguimiento, no dan En curso.
 *
 * Elección de propuesta del borrador (el doc la deja a criterio del
 * docente, que revisa y ajusta): todos los exigidos (según la regla del
 * tipo) apropiados → propuesta NEUTRA 'B' (cualitativo) / '8' (con nota);
 * el docente la sube a MB/O o define la nota según las evidencias.
 *
 * «Por revisar»: informe_trayectoria no tiene columna booleana ni
 * discriminador dedicado, se usa estado='por_revisar' (varchar estado,
 * familia borrador: 'borrador' | 'por_revisar' | 'confirmado'). Solo la
 * regeneración del borrador (tras resolver el saber sin evaluar) la limpia.
 */
@Injectable()
export class CierresService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly curso: CursoService,
    private readonly estructura: EstructuraService,
    private readonly saberes: SaberesService,
  ) {}

  /* ── Instancias de corte (Preceptoría/Admin, L2) ──────────────────── */

  /** Cortes del ciclo (lectura autenticada), orden natural por numero. */
  async listarCortesDeCiclo(cicloLectivoId: number): Promise<CorteVista[]> {
    await this.cicloO404(cicloLectivoId);
    return this.db
      .select({
        id: corteInforme.id,
        cicloLectivoId: corteInforme.cicloLectivoId,
        numero: corteInforme.numero,
        tipo: corteInforme.tipo,
      })
      .from(corteInforme)
      .where(eq(corteInforme.cicloLectivoId, cicloLectivoId))
      .orderBy(asc(corteInforme.numero), asc(corteInforme.id));
  }

  /** Alta de instancia (la 5.ª «período complementario» nace acá, L2). */
  async crearCorte(
    cicloLectivoId: number,
    data: { numero: number; tipo: TipoCorte },
  ): Promise<CorteVista> {
    await this.cicloO404(cicloLectivoId);
    try {
      const [fila] = await this.db
        .insert(corteInforme)
        .values({ cicloLectivoId, numero: data.numero, tipo: data.tipo })
        .returning();
      return fila as CorteVista;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * Edición de la instancia (numero siempre; tipo SOLO si el corte no está
   * en uso — cambiar el tipo invalidaría exigidos y borradores ya generados
   * con la regla del tipo anterior). El CHECK numero > 0 y la unicidad
   * (ciclo, numero, tipo) los defiende la tabla (409 vía 23505).
   */
  async actualizarCorte(
    cicloLectivoId: number,
    corteId: number,
    data: { numero?: number; tipo?: TipoCorte },
  ): Promise<CorteVista> {
    const corte = await this.corteDeCicloO404(cicloLectivoId, corteId);
    if (data.tipo !== undefined && data.tipo !== corte.tipo) {
      const enUso = await this.corteEnUso(corteId);
      if (enUso) {
        throw new ConflictException(
          'el corte está en uso (tiene saberes exigidos o informes generados) y no puede cambiar de tipo',
        );
      }
    }
    const cambios: Partial<typeof corteInforme.$inferInsert> = {};
    if (data.numero !== undefined) cambios.numero = data.numero;
    if (data.tipo !== undefined) cambios.tipo = data.tipo;
    try {
      const [fila] = await this.db
        .update(corteInforme)
        .set(cambios)
        .where(eq(corteInforme.id, corteId))
        .returning();
      return fila as CorteVista;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /** Borrado de instancia: 409 «en uso» si ya tiene exigidos o informes. */
  async borrarCorte(cicloLectivoId: number, corteId: number): Promise<void> {
    await this.corteDeCicloO404(cicloLectivoId, corteId);
    if (await this.corteEnUso(corteId)) {
      throw new ConflictException(
        'el corte está en uso (tiene saberes exigidos o informes generados) y no puede eliminarse',
      );
    }
    await this.db.delete(corteInforme).where(eq(corteInforme.id, corteId));
  }

  /* ── Exigidos por corte (docente, S3/L2) ──────────────────────────── */

  /**
   * Privacidad de los exigidos (L1 de versionado-informes): son seguimiento
   * privado del DOCENTE de la comisión — Preceptoría y otros docentes no
   * acceden (los cortes/borradores exponen exigidos con sus estados).
   */
  private async exigirDocentePrivado(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<void> {
    if (usuario.rol === ROLES.ADMIN) {
      return;
    }
    if (await this.curso.docenteDeComision(this.db, usuario.id, comisionId)) {
      return;
    }
    throw new ForbiddenException(
      'los exigidos y el borrador son seguimiento privado del docente de la comisión',
    );
  }

  /**
   * Cortes del ciclo de la comisión con sus exigidos resueltos (lectura
   * para el docente de la comisión o Preceptoría, ADR 0008): por cada
   * corte, los saber_requerido_corte que apuntan a comision_saber de ESTA
   * comisión, con identificador/texto y la marca de prioritario (S3), más
   * los conteos comunes/prioritarios.
   */
  async cortesDeComision(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<CortesComisionVista> {
    const com = await this.curso.comisionO404(comisionId);
    await this.exigirDocentePrivado(usuario, comisionId);
    const ctx = await this.curso.contextoComision(comisionId);

    const cortes = await this.db
      .select()
      .from(corteInforme)
      .where(eq(corteInforme.cicloLectivoId, ctx.cicloLectivoId))
      .orderBy(asc(corteInforme.numero), asc(corteInforme.id));

    const exigidosPorCorte = await this.exigidosDeCorte(
      this.db,
      cortes.map((c) => c.id),
      comisionId,
    );

    return {
      comisionId,
      cicloLectivoId: ctx.cicloLectivoId,
      cortes: cortes.map((c) => {
        const exigidos = exigidosPorCorte.get(c.id) ?? [];
        return {
          id: c.id,
          numero: c.numero,
          tipo: c.tipo,
          exigidos,
          comunes: exigidos.filter((e) => !e.prioritario).length,
          prioritarios: exigidos.filter((e) => e.prioritario).length,
        };
      }),
    };
  }

  /**
   * Reemplazo completo de los exigidos del corte para ESTA comisión (las
   * filas de saber_requerido_corte se scopean por comision_saber de la
   * comisión, S3/L2). Validaciones ANTES de escribir:
   * - quien llama dicta la comisión (403, sin bypass de rol);
   * - el corte existe (404) y es del ciclo lectivo de la comisión (422);
   * - cada id ∈ catálogo auto-provisionado de la comisión (422 listando
   *   ofensores);
   * - cierres con nota (cuatrimestral/final): SOLO prioritarios exigidos
   *   (400 explicando; los comunes pendientes siguen visibles en el
   *   seguimiento, tabla 1 del doc). incluirComunes solo aplica a
   *   informes cualitativos.
   */
  async reemplazarExigidos(
    usuario: UsuarioAutenticado,
    comisionId: number,
    corteId: number,
    data: ExigidosCorte,
  ): Promise<CorteComisionVista> {
    const com = await this.curso.comisionO404(comisionId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }
    const corte = await this.corteDeComisionO422(comisionId, corteId);

    await this.saberes.asegurarComisionSaber(this.db, comisionId);
    const catalogo = await this.catalogoPlano(this.db, comisionId);
    const porCs = new Map(catalogo.map((s) => [s.comisionSaberId, s] as const));

    const ids = [...new Set(data.comisionSaberIds)];
    const ajenos = ids.filter((id) => !porCs.has(id));
    if (ajenos.length > 0) {
      throw new UnprocessableEntityException(
        `los comision_saber ${ajenos.join(', ')} no pertenecen al catálogo de la comisión ${String(comisionId)}`,
      );
    }

    // incluirComunes (informes cualitativos, «1.5»): suma TODOS los comunes.
    const finales = new Set(ids);
    if (data.incluirComunes === true) {
      for (const s of catalogo) {
        if (!s.prioritario) finales.add(s.comisionSaberId);
      }
    }

    if (corte.tipo !== 'conceptual') {
      const comunes = [...finales].filter((id) => porCs.get(id)?.prioritario !== true);
      if (comunes.length > 0) {
        throw new BadRequestException(
          'en los cierres con nota (cuatrimestral/final) solo pueden exigirse saberes PRIORITARIOS: la acreditación se define por los prioritarios exigidos y los comunes pendientes siguen visibles en el seguimiento del alumno',
        );
      }
    }

    try {
      await this.db.transaction(async (tx) => {
        // Reemplazo completo: solo las filas cuya comision_saber es de esta
        // comisión (otras comisiones que comparten el corte no se tocan).
        const csIds = catalogo.map((s) => s.comisionSaberId);
        await tx
          .delete(saberRequeridoCorte)
          .where(and(eq(saberRequeridoCorte.corteId, corteId), inArray(saberRequeridoCorte.comisionSaberId, csIds)));
        if (finales.size > 0) {
          await tx
            .insert(saberRequeridoCorte)
            .values([...finales].map((comisionSaberId) => ({ corteId, comisionSaberId })));
        }
      });
    } catch (error) {
      traducirErrorPg(error);
    }

    const exigidos = [...finales]
      .map((id) => porCs.get(id) as ExigidoVista)
      .sort((a, b) => a.comisionSaberId - b.comisionSaberId);
    return {
      id: corte.id,
      numero: corte.numero,
      tipo: corte.tipo,
      exigidos,
      comunes: exigidos.filter((e) => !e.prioritario).length,
      prioritarios: exigidos.filter((e) => e.prioritario).length,
    };
  }

  /* ── Borrador del corte (docente) ─────────────────────────────────── */

  /**
   * Genera/refresca el borrador para TODO el curso: una fila por matrícula
   * vigente de la división de la comisión. Por cada exigido lee el
   * seguimiento VIGENTE; propone la valoración según la regla del tipo
   * (ENC si falta ≥1 exigido según el tipo; si no, propuesta neutra 'B'
   * cualitativo / '8' con nota — el docente la ajusta, doc «Revisar y
   * confirmar»); arma el comentario con los nombres de los exigidos
   * pendientes («El alumno debe acreditar los siguientes saberes: …», doc
   * §3) y marca 'por_revisar' cuando un exigido figura Sin evaluar (sin
   * registro o estado sin_evaluar). Las filas ya confirmadas no se tocan.
   * En la misma transacción refresca el snapshot informe_saber (el estado
   * de cada exigido CON seguimiento al momento del corte, doc: congelar el
   * resultado por saber).
   */
  async generarBorrador(
    usuario: UsuarioAutenticado,
    comisionId: number,
    corteId: number,
  ): Promise<BorradorVista> {
    const com = await this.curso.comisionO404(comisionId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }
    const corte = await this.corteDeComisionO422(comisionId, corteId);

    const exigidos = (await this.exigidosDeCorte(this.db, [corteId], comisionId)).get(corteId) ?? [];
    if (exigidos.length === 0) {
      throw new ConflictException(
        'configurá primero los saberes exigidos del corte: la selección determina qué pendientes pueden dar lugar a un En curso',
      );
    }

    const hoy = hoyISO();
    const matriculas = await this.db
      .select({ id: matricula.id })
      .from(matricula)
      .where(
        and(
          eq(matricula.divisionId, com.divisionId),
          lte(matricula.vigenciaDesde, hoy),
          or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, hoy)),
        ),
      )
      .orderBy(asc(matricula.id));

    const matriculaIds = matriculas.map((m) => m.id);
    const exigidoIds = exigidos.map((e) => e.comisionSaberId);

    // Seguimientos VIGENTES de los exigidos (null = sin registro → Sin evaluar).
    const seguimientos =
      matriculaIds.length === 0
        ? []
        : await this.db
            .select({
              id: seguimientoSaber.id,
              matriculaId: seguimientoSaber.matriculaId,
              comisionSaberId: seguimientoSaber.comisionSaberId,
              estado: seguimientoSaber.estado,
            })
            .from(seguimientoSaber)
            .where(
              and(
                eq(seguimientoSaber.vigente, true),
                inArray(seguimientoSaber.comisionSaberId, exigidoIds),
                inArray(seguimientoSaber.matriculaId, matriculaIds),
              ),
            );
    const seguimientoPor = (matriculaId: number, comisionSaberId: number) =>
      seguimientos.find((s) => s.matriculaId === matriculaId && s.comisionSaberId === comisionSaberId);

    try {
      await this.db.transaction(async (tx) => {
        const existentes = await tx
          .select()
          .from(informeTrayectoria)
          .where(
            and(eq(informeTrayectoria.comisionId, comisionId), eq(informeTrayectoria.corteId, corteId)),
          );
        const informePorMatricula = new Map(existentes.map((i) => [i.matriculaId, i] as const));

        for (const m of matriculas) {
          const detalleExigidos = exigidos.map((e) => ({
            ...e,
            seguimiento: seguimientoPor(m.id, e.comisionSaberId) ?? null,
          }));
          // Pendientes según la regla del tipo (tabla 1 del doc): en el
          // cualitativo cuentan comunes Y prioritarios exigidos; en el
          // cierre con nota solo los prioritarios exigidos.
          const pendientes = detalleExigidos.filter(
            (e) =>
              e.seguimiento?.estado !== 'apropiado' &&
              (corte.tipo === 'conceptual' || e.prioritario),
          );
          const sinEvaluar = detalleExigidos.some(
            (e) => e.seguimiento === null || e.seguimiento.estado === 'sin_evaluar',
          );

          const valoracion = pendientes.length > 0 ? 'ENC' : corte.tipo === 'conceptual' ? 'B' : '8';
          const comentarios =
            pendientes.length > 0
              ? `El alumno debe acreditar los siguientes saberes: ${pendientes.map((e) => e.texto).join(', ')}`
              : null;
          const estado = sinEvaluar ? 'por_revisar' : 'borrador';

          const previa = informePorMatricula.get(m.id);
          let informeId: number;
          if (previa === undefined) {
            const [insertada] = await tx
              .insert(informeTrayectoria)
              .values({
                matriculaId: m.id,
                comisionId,
                corteId,
                tipo: corte.tipo,
                estado,
                valoracion,
                comentarios,
                docenteId: usuario.id,
              })
              .returning({ id: informeTrayectoria.id });
            // returning() de un INSERT simple siempre trae una fila.
            informeId = (insertada as { id: number }).id;
          } else if (previa.estado === 'confirmado') {
            // Lo confirmado ya pasó a Preceptoría: no se regenera (doc:
            // la acreditación posterior se refleja en el siguiente corte).
            continue;
          } else {
            informeId = previa.id;
            await tx
              .update(informeTrayectoria)
              .set({
                tipo: corte.tipo,
                estado,
                valoracion,
                comentarios,
                docenteId: usuario.id,
                updatedAt: new Date(),
              })
              .where(eq(informeTrayectoria.id, previa.id));
          }

          // Snapshot informe_saber: el estado de cada exigido CON
          // seguimiento al momento del corte (seguimiento_id → el saber vía
          // seguimiento_saber.comision_saber_id; etiqueta = identificador
          // estable del saber). Regenerar refresca el snapshot.
          await tx.delete(informeSaber).where(eq(informeSaber.informeId, informeId));
          const conSeguimiento = detalleExigidos.filter((e) => e.seguimiento !== null);
          if (conSeguimiento.length > 0) {
            await tx.insert(informeSaber).values(
              conSeguimiento.map((e) => ({
                informeId,
                seguimientoId: (e.seguimiento as { id: number }).id,
                estadoAlPublicar: (e.seguimiento as { estado: 'apropiado' | 'pendiente' | 'sin_evaluar' }).estado,
                etiqueta: e.identificadorEstable,
              })),
            );
          }

          // Versionado (S1): cada generación (o regeneración) del borrador
          // agrega una versión 'borrador' con el docente como autor — la
          // regeneración tras ediciones NO borra las versiones anteriores,
          // la trazabilidad conserva el camino completo.
          await tx.insert(informeVersion).values({
            informeId,
            nro: await this.siguienteNroVersion(tx, informeId),
            origen: 'borrador',
            autorId: usuario.id,
            valoracion,
            comentarios,
          });
        }
      });
    } catch (error) {
      traducirErrorPg(error);
    }

    return this.borradorDeCorte(usuario, comisionId, corteId);
  }

  /**
   * El borrador del corte: filas por matrícula (valoración, comentario,
   * Por revisar) con el detalle de los exigidos y su estado VIGENTE (lo que
   * el docente necesita para resolver los «Sin evaluar» antes de pasar).
   * Lectura para el docente de la comisión o Preceptoría (ADR 0008).
   */
  async borradorDeCorte(
    usuario: UsuarioAutenticado,
    comisionId: number,
    corteId: number,
  ): Promise<BorradorVista> {
    await this.curso.comisionO404(comisionId);
    await this.exigirDocentePrivado(usuario, comisionId);
    const corte = await this.corteDeComisionO422(comisionId, corteId);

    const exigidos = (await this.exigidosDeCorte(this.db, [corteId], comisionId)).get(corteId) ?? [];
    const exigidoIds = exigidos.map((e) => e.comisionSaberId);

    const informes = await this.db
      .select({
        id: informeTrayectoria.id,
        matriculaId: informeTrayectoria.matriculaId,
        estado: informeTrayectoria.estado,
        valoracion: informeTrayectoria.valoracion,
        comentarios: informeTrayectoria.comentarios,
        docenteId: informeTrayectoria.docenteId,
        fechaCierre: informeTrayectoria.fechaCierre,
        alumnoNombre: alumno.nombre,
        alumnoApellido: alumno.apellido,
        alumnoId: alumno.id,
      })
      .from(informeTrayectoria)
      .innerJoin(matricula, eq(informeTrayectoria.matriculaId, matricula.id))
      .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
      .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
      .where(and(eq(informeTrayectoria.comisionId, comisionId), eq(informeTrayectoria.corteId, corteId)))
      .orderBy(asc(informeTrayectoria.matriculaId));

    const matriculaIds = informes.map((i) => i.matriculaId);
    const seguimientos =
      matriculaIds.length === 0 || exigidoIds.length === 0
        ? []
        : await this.db
            .select({
              id: seguimientoSaber.id,
              matriculaId: seguimientoSaber.matriculaId,
              comisionSaberId: seguimientoSaber.comisionSaberId,
              estado: seguimientoSaber.estado,
            })
            .from(seguimientoSaber)
            .where(
              and(
                eq(seguimientoSaber.vigente, true),
                inArray(seguimientoSaber.comisionSaberId, exigidoIds),
                inArray(seguimientoSaber.matriculaId, matriculaIds),
              ),
            );

    return {
      comisionId,
      corteId,
      corte: { numero: corte.numero, tipo: corte.tipo },
      filas: informes.map((i) => ({
        informeId: i.id,
        matriculaId: i.matriculaId,
        alumno: { id: i.alumnoId, nombre: i.alumnoNombre, apellido: i.alumnoApellido },
        valoracion: i.valoracion,
        comentarios: i.comentarios,
        estado: i.estado,
        porRevisar: i.estado === 'por_revisar',
        fechaCierre: i.fechaCierre,
        docenteId: i.docenteId,
        exigidos: exigidos.map((e) => {
          const seg = seguimientos.find(
            (s) => s.matriculaId === i.matriculaId && s.comisionSaberId === e.comisionSaberId,
          );
          return {
            ...e,
            estado: seg?.estado ?? null,
            seguimientoId: seg?.id ?? null,
          };
        }),
      })),
    };
  }

  /* ── Edición del informe y PASAR A PRECEPTORÍA ────────────────────── */

  /**
   * Edición de un informe de trayectoria:
   * - el DOCENTE de la comisión edita mientras esté en familia borrador
   *   (estado 'borrador' o 'por_revisar'); 409 si ya está 'confirmado'
   *   (pasó a Preceptoría, doc §2 «Pasar el corte a Preceptoría»);
   * - PRECEPTORÍA/ADMIN editan SOLO filas confirmadas (el «registro de
   *   Preceptoría», editable según permisos) dejando audit_log
   *   'edicion_informe_preceptoria' con autor, informe y valoración
   *   anterior (doc: «con registro de quién hizo cada cambio y cuándo»).
   * Validación de valoración según el tipo del corte (400 si no aplica).
   */
  async actualizarInforme(
    usuario: UsuarioAutenticado,
    informeId: number,
    data: InformePatch,
  ): Promise<InformeVista> {
    const [informe] = await this.db
      .select()
      .from(informeTrayectoria)
      .where(eq(informeTrayectoria.id, informeId))
      .limit(1);
    if (informe === undefined) {
      throw new NotFoundException(`informe ${String(informeId)} no encontrado`);
    }
    const [corte] = await this.db
      .select()
      .from(corteInforme)
      .where(eq(corteInforme.id, informe.corteId))
      .limit(1);
    if (corte === undefined) {
      throw new NotFoundException(`corte ${String(informe.corteId)} no encontrado`);
    }

    if (data.valoracion !== undefined) {
      await this.exigirValoracionValida(corte.tipo, data.valoracion);
    }

    const esPreceptoria = usuario.rol === ROLES.PRECEPTORIA || usuario.rol === ROLES.ADMIN;
    if (esPreceptoria) {
      if (informe.estado !== 'confirmado') {
        throw new ConflictException(
          'el informe todavía no pasó a Preceptoría (está en borrador): solo el docente de la comisión puede editarlo',
        );
      }
    } else {
      if (!(await this.curso.docenteDeComision(this.db, usuario.id, informe.comisionId))) {
        throw new ForbiddenException('No dictás esta comisión');
      }
      if (informe.estado === 'confirmado') {
        throw new ConflictException(
          'el informe ya se pasó a Preceptoría: el docente no puede editarlo (Preceptoría corrige con auditoría)',
        );
      }
    }

    const cambios: Partial<typeof informeTrayectoria.$inferInsert> = { updatedAt: new Date() };
    if (data.valoracion !== undefined) cambios.valoracion = data.valoracion;
    if (data.comentarios !== undefined) cambios.comentarios = data.comentarios;

    try {
      await this.db.transaction(async (tx) => {
        await tx.update(informeTrayectoria).set(cambios).where(eq(informeTrayectoria.id, informeId));
        // Versionado (S1): cada edición agrega una versión 'edicion' con el
        // estado NUEVO de la fila (autor = quien edita: docente de la
        // comisión o Preceptoría corrigiendo — la corrección también
        // pertenece a la trazabilidad del informe).
        await tx.insert(informeVersion).values({
          informeId,
          nro: await this.siguienteNroVersion(tx, informeId),
          origen: 'edicion',
          autorId: usuario.id,
          valoracion: cambios.valoracion ?? informe.valoracion,
          comentarios: cambios.comentarios ?? informe.comentarios,
        });
        if (esPreceptoria) {
          // Auditoría de la edición de Preceptoría (doc §2): quién, cuándo,
          // qué informe y el valor anterior.
          await tx.insert(auditLog).values({
            autorId: usuario.id,
            accion: 'edicion_informe_preceptoria',
            recurso: 'informe_trayectoria',
            recursoId: String(informeId),
            detalle: {
              autorId: usuario.id,
              autor: `${usuario.nombre} ${usuario.apellido}`,
              informeId,
              valoracionAnterior: informe.valoracion,
              valoracionNueva: cambios.valoracion ?? informe.valoracion,
              comentariosAnterior: informe.comentarios,
            },
          });
        }
      });
    } catch (error) {
      traducirErrorPg(error);
    }

    const [actualizado] = await this.db
      .select()
      .from(informeTrayectoria)
      .where(eq(informeTrayectoria.id, informeId))
      .limit(1);
    return actualizado as InformeVista;
  }

  /**
   * «PASAR NOTAS A INFORMES DE PRECEPTORÍA» (doc §2): todas las filas del
   * borrador del corte pasan a estado 'confirmado' con fecha de cierre y
   * docente. 409 (listando las filas) si alguna quedó «Por revisar» — el
   * docente resuelve los saberes sin evaluar y regenera antes de pasar.
   */
  async pasarAPreceptoria(
    usuario: UsuarioAutenticado,
    comisionId: number,
    corteId: number,
  ): Promise<{ comisionId: number; corteId: number; confirmados: number; fechaCierre: Date }> {
    await this.curso.comisionO404(comisionId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }
    const corte = await this.corteDeComisionO422(comisionId, corteId);

    const filas = await this.db
      .select({
        id: informeTrayectoria.id,
        estado: informeTrayectoria.estado,
        valoracion: informeTrayectoria.valoracion,
        comentarios: informeTrayectoria.comentarios,
        alumnoNombre: alumno.nombre,
        alumnoApellido: alumno.apellido,
      })
      .from(informeTrayectoria)
      .innerJoin(matricula, eq(informeTrayectoria.matriculaId, matricula.id))
      .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
      .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
      .where(and(eq(informeTrayectoria.comisionId, comisionId), eq(informeTrayectoria.corteId, corteId)));

    if (filas.length === 0) {
      throw new ConflictException(
        'no hay borrador generado para este corte: generá el borrador antes de pasarlo a Preceptoría',
      );
    }
    const porRevisar = filas.filter((f) => f.estado === 'por_revisar');
    if (porRevisar.length > 0) {
      const nombres = porRevisar.map((f) => `${f.alumnoApellido}, ${f.alumnoNombre}`).join('; ');
      throw new ConflictException(
        `hay ${String(porRevisar.length)} fila(s) Por revisar (${nombres}): resolvé los saberes sin evaluar, regenerá el borrador y volvé a pasar el corte`,
      );
    }

    const fechaCierre = new Date();
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(informeTrayectoria)
          .set({ estado: 'confirmado', fechaCierre, docenteId: usuario.id, updatedAt: fechaCierre })
          .where(and(eq(informeTrayectoria.comisionId, comisionId), eq(informeTrayectoria.corteId, corteId)));
        // Versionado (S2): la versión de envío por fila, con la valoración y
        // el comentario TAL COMO se enviaron y fecha = fecha_cierre. Solo
        // las filas que pasaban de la familia borrador (una re-ejecución
        // idempotente sobre un corte ya confirmado no duplica versiones).
        const aEnviar = filas.filter((f) => f.estado !== 'confirmado');
        for (const f of aEnviar) {
          await tx.insert(informeVersion).values({
            informeId: f.id,
            nro: await this.siguienteNroVersion(tx, f.id),
            origen: 'envio',
            autorId: usuario.id,
            fecha: fechaCierre,
            valoracion: f.valoracion,
            comentarios: f.comentarios,
          });
        }
      });
    } catch (error) {
      traducirErrorPg(error);
    }

    return { comisionId, corteId, confirmados: filas.length, fechaCierre };
  }

  /* ── Historial de versiones (docente de la comisión / ADMIN, S4) ──── */

  /**
   * La trazabilidad completa del informe (S1/S2): sus versiones ascendentes
   * por nro con autor (nombre y rol, para distinguir «Edición» de «Edición
   * Preceptoría» en la web). PRIVADO del docente de la comisión y de ADMIN:
   * la regla de privacidad de los exigidos (S3) se extiende al historial —
   * Preceptoría y otros docentes reciben 403, sin bypass de rol.
   */
  async versionesDeInforme(
    usuario: UsuarioAutenticado,
    informeId: number,
  ): Promise<VersionesInformeVista> {
    const [informe] = await this.db
      .select({ id: informeTrayectoria.id, comisionId: informeTrayectoria.comisionId })
      .from(informeTrayectoria)
      .where(eq(informeTrayectoria.id, informeId))
      .limit(1);
    if (informe === undefined) {
      throw new NotFoundException(`informe ${String(informeId)} no encontrado`);
    }
    if (
      usuario.rol !== ROLES.ADMIN &&
      !(await this.curso.docenteDeComision(this.db, usuario.id, informe.comisionId))
    ) {
      throw new ForbiddenException(
        'el historial de versiones es privado del docente de la comisión: los exigidos y su seguimiento no se comparten',
      );
    }

    const versiones = await this.db
      .select({
        nro: informeVersion.nro,
        origen: informeVersion.origen,
        autorId: informeVersion.autorId,
        autorNombre: usuarioTabla.nombre,
        autorApellido: usuarioTabla.apellido,
        autorRol: usuarioTabla.rol,
        fecha: informeVersion.fecha,
        valoracion: informeVersion.valoracion,
        comentarios: informeVersion.comentarios,
      })
      .from(informeVersion)
      .innerJoin(usuarioTabla, eq(informeVersion.autorId, usuarioTabla.id))
      .where(eq(informeVersion.informeId, informeId))
      .orderBy(asc(informeVersion.nro));

    return {
      informeId,
      versiones: versiones.map((v) => ({
        nro: v.nro,
        origen: v.origen,
        autorId: v.autorId,
        autorNombre: `${v.autorNombre} ${v.autorApellido}`,
        autorRol: v.autorRol,
        fecha: v.fecha,
        valoracion: v.valoracion,
        comentarios: v.comentarios,
      })),
    };
  }

  /* ── Registro de Preceptoría ──────────────────────────────────────── */

  /**
   * Cierres confirmados del ciclo (Preceptoría/Admin): por cada comisión del
   * ciclo con informes confirmados, las filas con valoración y comentario —
   * el «registro de Preceptoría» del que saldrán los boletines (la
   * publicación del boletín es un paso posterior, fuera de esta feature).
   * S3 (privacidad de los exigidos): esta vista NO expone los saberes
   * exigidos ni sus estados (informe_saber es snapshot privado del docente) —
   * solo alumno, valoración, comentario, fecha y docente de la comisión.
   * cicloLectivoId opcional: por defecto, el ciclo activo.
   */
  async cierresPreceptoria(
    usuario: UsuarioAutenticado,
    cicloLectivoId?: number,
  ): Promise<CierresPreceptoriaVista> {
    void usuario; // roles: @Roles en el controlador (PRECEPTORIA/ADMIN)
    let cicloId = cicloLectivoId;
    if (cicloId === undefined) {
      const activo = await this.estructura.cicloActivo();
      if (activo === null) {
        return { cicloLectivoId: null, cierres: [] };
      }
      cicloId = activo.id;
    }
    await this.cicloO404(cicloId);

    const comisiones = await this.db
      .select({
        id: comision.id,
        materiaNombre: materia.nombre,
        divisionNombre: division.nombre,
      })
      .from(comision)
      .innerJoin(materia, eq(comision.materiaId, materia.id))
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(cicloFormativo.turnoId, turno.id))
      .where(eq(turno.cicloLectivoId, cicloId))
      .orderBy(asc(comision.id));
    const comisionPorId = new Map(comisiones.map((c) => [c.id, c] as const));

    const informes =
      comisiones.length === 0
        ? []
        : await this.db
            .select({
              id: informeTrayectoria.id,
              comisionId: informeTrayectoria.comisionId,
              corteId: informeTrayectoria.corteId,
              corteNumero: corteInforme.numero,
              corteTipo: corteInforme.tipo,
              matriculaId: informeTrayectoria.matriculaId,
              estado: informeTrayectoria.estado,
              valoracion: informeTrayectoria.valoracion,
              comentarios: informeTrayectoria.comentarios,
              fechaCierre: informeTrayectoria.fechaCierre,
              docenteId: informeTrayectoria.docenteId,
              docenteNombre: usuarioTabla.nombre,
              docenteApellido: usuarioTabla.apellido,
              alumnoNombre: alumno.nombre,
              alumnoApellido: alumno.apellido,
            })
            .from(informeTrayectoria)
            .innerJoin(corteInforme, eq(informeTrayectoria.corteId, corteInforme.id))
            .innerJoin(usuarioTabla, eq(informeTrayectoria.docenteId, usuarioTabla.id))
            .innerJoin(matricula, eq(informeTrayectoria.matriculaId, matricula.id))
            .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
            .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
            .where(
              and(
                eq(informeTrayectoria.estado, 'confirmado'),
                inArray(informeTrayectoria.comisionId, [...comisionPorId.keys()]),
              ),
            )
            .orderBy(asc(informeTrayectoria.comisionId), asc(corteInforme.numero), asc(informeTrayectoria.matriculaId));

    const grupos = new Map<string, CierreGrupo>();
    for (const i of informes) {
      const com = comisionPorId.get(i.comisionId);
      if (com === undefined) continue;
      const clave = `${String(i.comisionId)}:${String(i.corteId)}`;
      let grupo = grupos.get(clave);
      if (grupo === undefined) {
        grupo = {
          comisionId: i.comisionId,
          comision: { id: com.id, materia: com.materiaNombre, division: com.divisionNombre },
          corteId: i.corteId,
          corte: { numero: i.corteNumero, tipo: i.corteTipo },
          filas: [],
          total: 0,
        };
        grupos.set(clave, grupo);
      }
      grupo.filas.push({
        informeId: i.id,
        matriculaId: i.matriculaId,
        alumno: { nombre: i.alumnoNombre, apellido: i.alumnoApellido },
        valoracion: i.valoracion,
        comentarios: i.comentarios,
        fechaCierre: i.fechaCierre,
        estado: i.estado,
        docenteId: i.docenteId,
        docenteNombre: `${i.docenteNombre} ${i.docenteApellido}`,
      });
      grupo.total++;
    }

    return { cicloLectivoId: cicloId, cierres: [...grupos.values()] };
  }

  /* ── Helpers privados ─────────────────────────────────────────────── */

  private async cicloO404(cicloLectivoId: number): Promise<typeof cicloLectivo.$inferSelect> {
    const [ciclo] = await this.db
      .select()
      .from(cicloLectivo)
      .where(eq(cicloLectivo.id, cicloLectivoId))
      .limit(1);
    if (ciclo === undefined) {
      throw new NotFoundException(`ciclo lectivo ${String(cicloLectivoId)} no encontrado`);
    }
    return ciclo;
  }

  private async corteDeCicloO404(
    cicloLectivoId: number,
    corteId: number,
  ): Promise<typeof corteInforme.$inferSelect> {
    const [corte] = await this.db
      .select()
      .from(corteInforme)
      .where(and(eq(corteInforme.id, corteId), eq(corteInforme.cicloLectivoId, cicloLectivoId)))
      .limit(1);
    if (corte === undefined) {
      throw new NotFoundException(
        `corte ${String(corteId)} no encontrado en el ciclo lectivo ${String(cicloLectivoId)}`,
      );
    }
    return corte;
  }

  /** Corte existe (404) y es del ciclo lectivo de la comisión (422). */
  private async corteDeComisionO422(
    comisionId: number,
    corteId: number,
  ): Promise<typeof corteInforme.$inferSelect> {
    const [corte] = await this.db
      .select()
      .from(corteInforme)
      .where(eq(corteInforme.id, corteId))
      .limit(1);
    if (corte === undefined) {
      throw new NotFoundException(`corte ${String(corteId)} no encontrado`);
    }
    const ctx = await this.curso.contextoComision(comisionId);
    if (corte.cicloLectivoId !== ctx.cicloLectivoId) {
      throw new UnprocessableEntityException(
        `el corte ${String(corteId)} no pertenece al ciclo lectivo ${String(ctx.cicloLectivoId)} de la comisión ${String(comisionId)}`,
      );
    }
    return corte;
  }

  /** Nro siguiente de versión del informe: máx. existente + 1, leído DENTRO
   * de la transacción que inserta (S1: nro secuencial por informe 1..n). */
  private async siguienteNroVersion(cliente: Cliente, informeId: number): Promise<number> {
    const [fila] = await cliente
      .select({ maximo: sql<number | null>`max(${informeVersion.nro})` })
      .from(informeVersion)
      .where(eq(informeVersion.informeId, informeId));
    return (fila?.maximo ?? 0) + 1;
  }

  /** ¿El corte ya tiene exigidos o informes? (borrado/cambio de tipo → 409). */
  private async corteEnUso(corteId: number): Promise<boolean> {
    const [exigidos] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(saberRequeridoCorte)
      .where(eq(saberRequeridoCorte.corteId, corteId));
    if ((exigidos?.total ?? 0) > 0) return true;
    const [informes] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(informeTrayectoria)
      .where(eq(informeTrayectoria.corteId, corteId));
    return (informes?.total ?? 0) > 0;
  }

  /** Exigidos de uno o más cortes, scopeados a comision_saber de la
   * comisión (saber_requerido_corte apunta al corte + comision_saber; la
   * pertenencia a la comisión la da comision_saber.comision_id). */
  private async exigidosDeCorte(
    cliente: Cliente,
    corteIds: number[],
    comisionId: number,
  ): Promise<Map<number, ExigidoVista[]>> {
    if (corteIds.length === 0) return new Map();
    const filas = await cliente
      .select({
        corteId: saberRequeridoCorte.corteId,
        comisionSaberId: comisionSaber.id,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
        prioritario: saber.nodalMinimo,
      })
      .from(saberRequeridoCorte)
      .innerJoin(comisionSaber, eq(saberRequeridoCorte.comisionSaberId, comisionSaber.id))
      .innerJoin(saber, eq(comisionSaber.saberId, saber.id))
      .where(
        and(
          inArray(saberRequeridoCorte.corteId, corteIds),
          eq(comisionSaber.comisionId, comisionId),
        ),
      )
      .orderBy(asc(comisionSaber.id));
    const mapa = new Map<number, ExigidoVista[]>();
    for (const f of filas) {
      const lista = mapa.get(f.corteId) ?? [];
      lista.push({
        comisionSaberId: f.comisionSaberId,
        identificadorEstable: f.identificadorEstable,
        texto: f.texto,
        prioritario: f.prioritario,
      });
      mapa.set(f.corteId, lista);
    }
    return mapa;
  }

  /** Catálogo plano de la comisión (comision_saber ↔ saber), ya provisionado. */
  private async catalogoPlano(
    cliente: Cliente,
    comisionId: number,
  ): Promise<Array<ExigidoVista>> {
    return cliente
      .select({
        comisionSaberId: comisionSaber.id,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
        prioritario: saber.nodalMinimo,
      })
      .from(comisionSaber)
      .innerJoin(saber, eq(comisionSaber.saberId, saber.id))
      .where(eq(comisionSaber.comisionId, comisionId))
      .orderBy(asc(comisionSaber.id));
  }

  /**
   * Valoración válida para el tipo de corte (400 explicando si no):
   * - conceptual: B / MB / O / ENC (doc tabla 1: «Bien, Muy bien, Óptimo o
   *   En curso»);
   * - cuatrimestral/final: códigos ACTIVOS del catálogo valor_nota con
   *   equivalencia numérica 7-10 (7, 8, 9, 10 y equivalentes institucionales
   *   activos como B/MB/OP/AP), o ENC / AUS como opciones institucionales
   *   («En curso u otra opción institucional habilitada», doc tabla 1).
   */
  private async exigirValoracionValida(tipo: TipoCorte, valoracion: string): Promise<void> {
    if (tipo === 'conceptual') {
      const permitidas = ['B', 'MB', 'O', 'ENC'];
      if (!permitidas.includes(valoracion)) {
        throw new BadRequestException(
          `valoración '${valoracion}' no válida para un informe cualitativo: se esperaba B (Bien), MB (Muy bien), O (Óptimo) o ENC (En curso)`,
        );
      }
      return;
    }
    const codigos = await this.db
      .select({ codigo: valorNota.codigo })
      .from(valorNota)
      .where(
        and(
          eq(valorNota.activo, true),
          gte(valorNota.equivalenciaNumerica, 7),
          lte(valorNota.equivalenciaNumerica, 10),
        ),
      );
    const permitidas = new Set([...codigos.map((c) => c.codigo), 'ENC', 'AUS']);
    if (!permitidas.has(valoracion)) {
      throw new BadRequestException(
        `valoración '${valoracion}' no válida para un cierre con nota: se esperaba una nota de 7 a 10 (código activo del catálogo valor_nota), ENC (En curso) o AUS`,
      );
    }
  }
}

/* ── Vistas (contratos de respuesta) ─────────────────────────────────── */

export interface CorteVista {
  id: number;
  cicloLectivoId: number;
  numero: number;
  tipo: TipoCorte;
}

export interface ExigidoVista {
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  prioritario: boolean;
}

export interface CorteComisionVista {
  id: number;
  numero: number;
  tipo: TipoCorte;
  exigidos: ExigidoVista[];
  comunes: number;
  prioritarios: number;
}

export interface CortesComisionVista {
  comisionId: number;
  cicloLectivoId: number;
  cortes: CorteComisionVista[];
}

export interface FilaBorrador {
  informeId: number;
  matriculaId: number;
  alumno: { id: number; nombre: string; apellido: string };
  valoracion: string | null;
  comentarios: string | null;
  /** 'borrador' | 'por_revisar' | 'confirmado'. */
  estado: string;
  porRevisar: boolean;
  fechaCierre: Date | null;
  docenteId: number;
  exigidos: Array<
    ExigidoVista & {
      /** Estado del seguimiento VIGENTE; null = sin registro (Sin evaluar). */
      estado: 'apropiado' | 'pendiente' | 'sin_evaluar' | null;
      seguimientoId: number | null;
    }
  >;
}

export interface BorradorVista {
  comisionId: number;
  corteId: number;
  corte: { numero: number; tipo: TipoCorte };
  filas: FilaBorrador[];
}

export type InformeVista = typeof informeTrayectoria.$inferSelect;

/** Versión guardada del informe (S1/S2): nro secuencial por informe,
 * origen 'borrador' (generación) | 'edicion' (docente o corrección de
 * Preceptoría) | 'envio' (pasar a Preceptoría, fecha = fecha_cierre). */
export interface VersionInformeVista {
  nro: number;
  origen: string;
  autorId: number;
  autorNombre: string;
  /** Rol del autor (DOCENTE / PRECEPTORIA / ADMIN): la web lo usa para
   * etiquetar la edición de Preceptoría distinta de la del docente. */
  autorRol: string;
  fecha: Date;
  valoracion: string | null;
  comentarios: string | null;
}

export interface VersionesInformeVista {
  informeId: number;
  versiones: VersionInformeVista[];
}

export interface CierreGrupo {
  comisionId: number;
  comision: { id: number; materia: string; division: string };
  corteId: number;
  corte: { numero: number; tipo: TipoCorte };
  filas: Array<{
    informeId: number;
    matriculaId: number;
    alumno: { nombre: string; apellido: string };
    valoracion: string | null;
    comentarios: string | null;
    fechaCierre: Date | null;
    /** Siempre 'confirmado' (la vista filtra por ese estado, S3). */
    estado: string;
    docenteId: number;
    /** Docente de la comisión que pasó el informe (S3: sin exigidos). */
    docenteNombre: string;
  }>;
  total: number;
}

export interface CierresPreceptoriaVista {
  cicloLectivoId: number | null;
  cierres: CierreGrupo[];
}
