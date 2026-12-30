import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, eq, inArray, notExists, sql } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  bloqueContenido,
  comisionSaber,
  programaAnual,
  programaBloque,
  propuestaSaber,
  saber,
  tema,
  temaSaber,
  unidad,
  usuario as usuarioTabla,
} from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { traducirErrorPg } from '../../common/db-errors';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';
import { ProgramaService } from '../programa/programa.service';
import type {
  ActualizarSaber,
  CrearPropuesta,
  CrearSaber,
  CrearSaberDeUnidad,
  ResolverPropuesta,
} from './saberes.dto';

/** Tipo del cliente dentro de una transacción Drizzle (mismos builders). */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Cliente = Database | Tx;

/**
 * T1 (S1, S7; L1/L2 + flujo-docente R2.1.1): catálogo de saberes. El saber
 * pertenece al PROGRAMA anual (programa_anual_id, ancla de propiedad) y se
 * vincula a uno o más TEMAS vía tema_saber (S1 de R2.1.1, decisión L2:
 * multi-vínculo con UN único seguimiento por (matrícula, comision_saber));
 * saber.unidad_id queda como columna legacy NULLABLE (migración 0004).
 * Lo crea/edita/borra el DOCENTE dueño del programa (exigirDuenoPrograma,
 * 403 'no dictás esta materia en este año/ciclo') o ADMIN. El
 * identificador estable se genera en el servicio y NUNCA cambia (DER §5,
 * invariante 10). S3 (L2): «nodal mínimo» se renombra «saber prioritario»
 * en terminología (alias prioritario en las respuestas; columna intacta).
 *
 * Identificador estable — esquema: secuencia institucional 'S' + 4 dígitos
 * con ceros (S0001, S0002, …) = max(sufijo numérico existente) + 1. La
 * restricción saber_identificador_estable_uq es GLOBAL (invariante 10), por
 * lo que la secuencia es de toda la institución y no por programa: dos
 * programas con contadores propios colisionarían en S0001. max+1 nunca
 * reasigna el identificador de un saber VIVO; un identificador retirado por
 * borrado (posible solo cuando el saber no tiene referencias, 409 en caso
 * contrario) puede volver a asignarse más adelante, sin efecto sobre datos
 * históricos: el borrado exige cero referencias.
 */
@Injectable()
export class SaberesService {
  readonly saberes: CrudTabla<typeof saber>;
  private readonly db: Database;

  constructor(
    @Inject(DB) db: Database,
    private readonly programa: ProgramaService,
    private readonly curso: CursoService,
  ) {
    this.db = db;
    this.saberes = new CrudTabla(db, saber, { nombreRecurso: 'saber' });
  }

  /**
   * S1 (flujo-docente R2.1.1 L2): alta de saber a NIVEL PROGRAMA. El docente
   * dueño del programa (o ADMIN); el saber pertenece al programa anual
   * (ancla de propiedad, unidad_id null — columna legacy) y se vincula
   * opcionalmente a uno o más temas del MISMO programa vía tema_saber (422
   * listando ofensores). revision_actual nace en 1; el identificador
   * estable (S000x global) lo genera el servicio y no cambia.
   */
  async crearSaber(
    usuario: UsuarioAutenticado,
    programaId: number,
    data: CrearSaber,
  ): Promise<SaberVista> {
    const prog = await this.programa.programaO404(programaId);
    await this.programa.exigirDuenoPrograma(usuario, prog);
    const temaIds = [...new Set(data.temaIds ?? [])];
    if (temaIds.length > 0) {
      await this.exigirTemasDePrograma(temaIds, prog.id);
    }

    try {
      return await this.db.transaction(async (tx) => {
        const identificador = await this.siguienteIdentificador(tx);
        const [nuevo] = await tx
          .insert(saber)
          .values({
            programaAnualId: prog.id,
            identificadorEstable: identificador,
            texto: data.texto,
            nodalMinimo: data.nodalMinimo ?? false,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const fila = nuevo as typeof saber.$inferSelect;
        const temas = await this.vincularTemas(tx, fila.id, temaIds);
        return this.aSaberVista(fila, temas);
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * DEPRECADO (S1 de R2.1.1): alias de compatibilidad del alta por unidad
   * (POST /unidades/:id/saberes, consumido por la web actual de
   * Configuración de materias hasta Registros v2). El saber se crea a nivel
   * programa (unidad_id null) y se vincula a TODOS los temas de esa unidad —
   * misma traducción unidad→temas que el backfill de la migración 0004.
   */
  async crearSaberDeUnidad(
    usuario: UsuarioAutenticado,
    unidadId: number,
    data: CrearSaberDeUnidad,
  ): Promise<SaberVista> {
    const prog = await this.programa.programaDeUnidad(unidadId);
    await this.programa.exigirDuenoPrograma(usuario, prog);
    const temaIds = await this.idsTemasDeUnidad(unidadId);

    try {
      return await this.db.transaction(async (tx) => {
        const identificador = await this.siguienteIdentificador(tx);
        const [nuevo] = await tx
          .insert(saber)
          .values({
            programaAnualId: prog.id,
            identificadorEstable: identificador,
            texto: data.texto,
            nodalMinimo: data.nodalMinimo ?? false,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const fila = nuevo as typeof saber.$inferSelect;
        const temas = await this.vincularTemas(tx, fila.id, temaIds);
        return this.aSaberVista(fila, temas);
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S1: saberes del programa anual con sus temas (lectura para cualquier
   * usuario autenticado). El vínculo es multi-tema (tema_saber); un saber
   * sin vínculos devuelve temas: []. Orden natural por la primera posición
   * del saber en el árbol (bloque → unidad → tema) y a la par por id.
   */
  async listarSaberesDePrograma(programaId: number): Promise<SaberListado[]> {
    await this.programa.programaO404(programaId);
    const saberesFilas = await this.db
      .select()
      .from(saber)
      .where(eq(saber.programaAnualId, programaId))
      .orderBy(asc(saber.id));
    if (saberesFilas.length === 0) {
      return [];
    }

    const vinculos = await this.db
      .select({
        saberId: temaSaber.saberId,
        programaBloqueId: programaBloque.id,
        bloqueOrden: programaBloque.orden,
        unidadId: unidad.id,
        unidadOrden: unidad.orden,
        temaId: tema.id,
        temaOrden: tema.orden,
        temaNombre: tema.nombre,
      })
      .from(temaSaber)
      .innerJoin(tema, eq(temaSaber.temaId, tema.id))
      .innerJoin(unidad, eq(tema.unidadId, unidad.id))
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .where(
        and(
          inArray(
            temaSaber.saberId,
            saberesFilas.map((s) => s.id),
          ),
          eq(programaBloque.programaAnualId, programaId),
        ),
      )
      .orderBy(
        asc(programaBloque.orden),
        asc(programaBloque.id),
        asc(unidad.orden),
        asc(unidad.id),
        asc(tema.orden),
        asc(tema.id),
      );

    const temasPorSaber = new Map<number, TemaRef[]>();
    const posicionPorSaber = new Map<number, number[]>();
    for (const v of vinculos) {
      const lista = temasPorSaber.get(v.saberId) ?? [];
      lista.push({ id: v.temaId, nombre: v.temaNombre });
      temasPorSaber.set(v.saberId, lista);
      const clave = [v.bloqueOrden, v.programaBloqueId, v.unidadOrden, v.unidadId, v.temaOrden, v.temaId];
      const previa = posicionPorSaber.get(v.saberId);
      if (previa === undefined || comparaClaves(clave, previa) < 0) {
        posicionPorSaber.set(v.saberId, clave);
      }
    }

    return [...saberesFilas]
      .sort((a, b) => {
        const pa = posicionPorSaber.get(a.id);
        const pb = posicionPorSaber.get(b.id);
        if (pa === undefined && pb === undefined) return a.id - b.id;
        if (pa === undefined) return 1;
        if (pb === undefined) return -1;
        const c = comparaClaves(pa, pb);
        return c !== 0 ? c : a.id - b.id;
      })
      .map((s) => ({
        id: s.id,
        identificadorEstable: s.identificadorEstable,
        texto: s.texto,
        nodalMinimo: s.nodalMinimo,
        prioritario: s.nodalMinimo,
        revisionActual: s.revisionActual,
        temas: temasPorSaber.get(s.id) ?? [],
      }));
  }

  /**
   * S7 (L2) + S1 (R2.1.1): edición del saber — texto, marca de prioritario
   * (nodalMinimo) y temaIds, que REEMPLAZA los vínculos tema_saber por
   * completo (misma semántica que los tags de saberes de las columnas; 422
   * si algún tema es de otro programa). El identificador estable no se
   * toca (invariante 10). Cambiar el texto incrementa revision_actual (+1):
   * número de revisión como rastro mínimo; una tabla de historial completa
   * queda para una feature posterior (nota del DER §5).
   */
  async actualizarSaber(
    usuario: UsuarioAutenticado,
    id: number,
    data: ActualizarSaber,
  ): Promise<SaberVista> {
    const actual = await this.saberes.detalle(id);
    const prog = await this.programa.programaO404(actual.programaAnualId);
    await this.programa.exigirDuenoPrograma(usuario, prog);

    const temaIds = data.temaIds === undefined ? undefined : [...new Set(data.temaIds)];
    if (temaIds !== undefined && temaIds.length > 0) {
      await this.exigirTemasDePrograma(temaIds, actual.programaAnualId);
    }

    try {
      return await this.db.transaction(async (tx) => {
        const cambios: Partial<typeof saber.$inferInsert> = {};
        if (data.texto !== undefined) cambios.texto = data.texto;
        if (data.nodalMinimo !== undefined) cambios.nodalMinimo = data.nodalMinimo;
        if (data.texto !== undefined && data.texto !== actual.texto) {
          cambios.revisionActual = actual.revisionActual + 1;
        }
        let fila = actual;
        if (Object.keys(cambios).length > 0) {
          const [actualizada] = await tx
            .update(saber)
            .set(cambios)
            .where(eq(saber.id, id))
            .returning();
          fila = actualizada as typeof saber.$inferSelect;
        }
        if (temaIds !== undefined) {
          // Reemplazo completo de los vínculos (delete + insert) en la MISMA
          // transacción que el saber.
          await tx.delete(temaSaber).where(eq(temaSaber.saberId, id));
          await this.vincularTemas(tx, id, temaIds);
        }
        return this.aSaberVista(fila, await this.temasDeSaber(tx, id));
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S7 (L2): borrado del saber — docente dueño (o ADMIN). Si está referido
   * por comision_saber/seguimiento (o tema_saber/propuesta_saber), el FK
   * restrict responde 409 «recurso en uso» (23503).
   */
  async eliminarSaber(usuario: UsuarioAutenticado, id: number): Promise<void> {
    const actual = await this.saberes.detalle(id);
    const prog = await this.programa.programaO404(actual.programaAnualId);
    await this.programa.exigirDuenoPrograma(usuario, prog);
    await this.saberes.eliminar(id);
  }

  /**
   * T1 (S1 de R2.1.1): catálogo de saberes de la comisión — «el catálogo de
   * saberes de la comisión» que consumirán la matriz (evaluaciones) y el
   * seguimiento. Lectura para el docente de la comisión o Preceptoría (ADR
   * 0008: consulta habilitada, mismo criterio que el resto de la comisión).
   * Garantiza la provisión de comision_saber (idempotente, UNA fila por
   * saber del programa — sin duplicar por tema) y devuelve el árbol
   * programa → bloques → unidades → temas → saberes con el
   * comisionSaberId; los saberes SIN vínculo a temas van en la lista plana
   * `sinTema` (ya no cuelgan de una unidad, S1).
   */
  async catalogoDeComision(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<CatalogoComision> {
    await this.curso.comisionO404(comisionId);
    await this.curso.exigirLecturaComision(usuario, comisionId);
    const programaId = await this.asegurarComisionSaber(this.db, comisionId);
    if (programaId === null) {
      return { comisionId, programa: null, bloques: [], sinTema: [] };
    }

    const filas = await this.filasCatalogo(this.db, comisionId);
    const sinTema = await this.saberesSinTema(this.db, comisionId);
    const { bloques } = agruparCatalogoPorTemas(filas, (f) => filaSaberCatalogo(f as FilaSaberCatalogo));
    return {
      comisionId,
      programa: { id: programaId },
      bloques,
      sinTema: sinTema.map(filaSaberCatalogo),
    };
  }

  /**
   * T1: auto-provisión de comision_saber — asegura que exista una fila por
   * cada saber del programa anual de la comisión (materia+año+ciclo, ADR
   * 0011). Idempotente: inserta solo los faltantes (ON CONFLICT DO NOTHING
   * ante carreras) y reutiliza las existentes. Sin programa cargado no hay
   * nada que provisionar (devuelve null).
   */
  async asegurarComisionSaber(cliente: Cliente, comisionId: number): Promise<number | null> {
    const prog = await this.programaAnualDeComision(comisionId);
    if (prog === null) {
      return null;
    }

    const idsSaber = await cliente
      .select({ id: saber.id })
      .from(saber)
      .where(eq(saber.programaAnualId, prog.id));
    if (idsSaber.length === 0) {
      return prog.id;
    }

    const existentes = await cliente
      .select({ saberId: comisionSaber.saberId })
      .from(comisionSaber)
      .where(eq(comisionSaber.comisionId, comisionId));
    const yaEstan = new Set(existentes.map((e) => e.saberId));
    const faltantes = idsSaber.filter((s) => !yaEstan.has(s.id)).map((s) => s.id);
    if (faltantes.length > 0) {
      await cliente
        .insert(comisionSaber)
        .values(faltantes.map((saberId) => ({ comisionId, saberId })))
        .onConflictDoNothing();
    }
    return prog.id;
  }

  /**
   * Filas del catálogo de la comisión (S1 de R2.1.1): una por (bloque,
   * unidad, tema) más una por vínculo tema_saber — saber/comisionSaberId
   * null en los temas sin saberes. El árbol se arma con
   * agruparCatalogoPorTemas; un saber vinculado a varios temas aparece una
   * vez POR TEMA (el seguimiento sigue siendo único por (matrícula,
   * comision_saber), L2). Público: seguimiento.service lo reutiliza para la
   * vista de trayectoria.
   */
  async filasCatalogo(cliente: Cliente, comisionId: number): Promise<FilaCatalogoTema[]> {
    const prog = await this.programaAnualDeComision(comisionId);
    if (prog === null) {
      return [];
    }
    return cliente
      .select({
        programaBloqueId: programaBloque.id,
        bloqueOrden: programaBloque.orden,
        bloqueCodigo: bloqueContenido.codigo,
        bloqueNombre: bloqueContenido.nombre,
        cuatrimestre: bloqueContenido.cuatrimestre,
        unidadId: unidad.id,
        unidadNombre: unidad.nombre,
        letraJerarquia: unidad.letraJerarquia,
        unidadOrden: unidad.orden,
        temaId: tema.id,
        temaNombre: tema.nombre,
        temaNumeroJerarquia: tema.numeroJerarquia,
        temaOrden: tema.orden,
        saberId: saber.id,
        comisionSaberId: comisionSaber.id,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
        nodalMinimo: saber.nodalMinimo,
        revisionActual: saber.revisionActual,
      })
      .from(programaBloque)
      .innerJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .innerJoin(unidad, eq(unidad.programaBloqueId, programaBloque.id))
      .innerJoin(tema, eq(tema.unidadId, unidad.id))
      .leftJoin(temaSaber, eq(temaSaber.temaId, tema.id))
      .leftJoin(saber, and(eq(temaSaber.saberId, saber.id), eq(saber.programaAnualId, prog.id)))
      .leftJoin(
        comisionSaber,
        and(eq(comisionSaber.saberId, temaSaber.saberId), eq(comisionSaber.comisionId, comisionId)),
      )
      .where(eq(programaBloque.programaAnualId, prog.id))
      .orderBy(
        asc(programaBloque.orden),
        asc(programaBloque.id),
        asc(unidad.orden),
        asc(unidad.id),
        asc(tema.orden),
        asc(tema.id),
        asc(saber.id),
      );
  }

  /**
   * Saberes del catálogo de la comisión SIN vínculo a ningún tema (S1 de
   * R2.1.1): van en la lista plana `sinTema` del catálogo y de la
   * trayectoria. Público: seguimiento.service lo reutiliza.
   */
  async saberesSinTema(cliente: Cliente, comisionId: number): Promise<FilaSaberCatalogo[]> {
    return cliente
      .select({
        saberId: saber.id,
        comisionSaberId: comisionSaber.id,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
        nodalMinimo: saber.nodalMinimo,
        revisionActual: saber.revisionActual,
      })
      .from(comisionSaber)
      .innerJoin(saber, eq(comisionSaber.saberId, saber.id))
      .where(
        and(
          eq(comisionSaber.comisionId, comisionId),
          notExists(
            cliente.select({ uno: sql`1` }).from(temaSaber).where(eq(temaSaber.saberId, saber.id)),
          ),
        ),
      )
      .orderBy(asc(saber.id));
  }

  /* ── T3 (S6, DER §5 «Proponer saber») ────────────────────────────── */

  /**
   * T3 (S6): el docente de la comisión propone un saber desde el libro de
   * aula o los Registros. programa_anual_id se deriva del programa de la
   * comisión (materia+año+ciclo, ADR 0011); el tema es opcional y, si vino,
   * debe pertenecer a ese programa (422). Nace en estado 'pendiente'
   * (default de la base); la revisión la hace el dueño del programa en
   * Configuración de materias (resolverPropuesta).
   */
  async crearPropuesta(
    usuario: UsuarioAutenticado,
    comisionId: number,
    data: CrearPropuesta,
  ): Promise<typeof propuestaSaber.$inferSelect> {
    const com = await this.curso.comisionO404(comisionId);
    if (!(await this.curso.docenteDeComision(this.db, usuario.id, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    const prog = await this.programaAnualDeComision(comisionId);
    if (prog === null) {
      throw new UnprocessableEntityException(
        `la comisión ${String(comisionId)} no tiene programa anual cargado para su materia y año`,
      );
    }

    if (data.temaId !== undefined) {
      const [temaOk] = await this.db
        .select({ id: tema.id })
        .from(tema)
        .innerJoin(unidad, eq(tema.unidadId, unidad.id))
        .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
        .where(and(eq(tema.id, data.temaId), eq(programaBloque.programaAnualId, prog.id)))
        .limit(1);
      if (temaOk === undefined) {
        throw new UnprocessableEntityException(
          `el tema ${String(data.temaId)} no pertenece al programa anual de la comisión`,
        );
      }
    }

    try {
      const [nueva] = await this.db
        .insert(propuestaSaber)
        .values({
          programaAnualId: prog.id,
          temaId: data.temaId ?? null,
          texto: data.texto,
          autorId: usuario.id,
          origen: data.origen,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return nueva as typeof propuestaSaber.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * T3 (S6): propuestas del programa anual (pendientes y resueltas) para la
   * revisión en Configuración de materias — solo el docente dueño del
   * programa (o ADMIN). Incluye autor, tema y saber vinculado/creado.
   */
  async listarPropuestas(
    usuario: UsuarioAutenticado,
    programaId: number,
  ): Promise<PropuestaSaberVista[]> {
    const prog = await this.programa.programaO404(programaId);
    await this.programa.exigirDuenoPrograma(usuario, prog);

    const filas = await this.db
      .select({
        id: propuestaSaber.id,
        texto: propuestaSaber.texto,
        origen: propuestaSaber.origen,
        estadoRevision: propuestaSaber.estadoRevision,
        autorId: usuarioTabla.id,
        autorNombre: usuarioTabla.nombre,
        autorApellido: usuarioTabla.apellido,
        temaId: propuestaSaber.temaId,
        temaNombre: tema.nombre,
        saberId: propuestaSaber.saberId,
        saberIdentificador: saber.identificadorEstable,
        createdAt: propuestaSaber.createdAt,
      })
      .from(propuestaSaber)
      .innerJoin(usuarioTabla, eq(propuestaSaber.autorId, usuarioTabla.id))
      .leftJoin(tema, eq(propuestaSaber.temaId, tema.id))
      .leftJoin(saber, eq(propuestaSaber.saberId, saber.id))
      .where(eq(propuestaSaber.programaAnualId, programaId))
      .orderBy(asc(propuestaSaber.id));

    return filas.map((f) => ({
      id: f.id,
      texto: f.texto,
      origen: f.origen,
      estadoRevision: f.estadoRevision,
      autor: { id: f.autorId, nombre: f.autorNombre, apellido: f.autorApellido },
      temaId: f.temaId,
      temaNombre: f.temaNombre,
      saberId: f.saberId,
      saberIdentificadorEstable: f.saberIdentificador,
      createdAt: f.createdAt,
    }));
  }

  /**
   * T3 (S6): revisión de la propuesta por el dueño del programa (o ADMIN) —
   * el bucle «Proponer saber» del DER §5: dar de alta el saber nuevo
   * (accion 'crear', exige la unidad destino del MISMO programa) o vincular
   * un saber existente del programa (accion 'vincular', exige saberId). En
   * ambos casos la propuesta queda 'incorporada' con saber_id cargado. Solo
   * se resuelven propuestas pendientes (409 si ya fue resuelta).
   */
  async resolverPropuesta(
    usuario: UsuarioAutenticado,
    propuestaId: number,
    data: ResolverPropuesta,
  ): Promise<typeof propuestaSaber.$inferSelect> {
    const [prop] = await this.db
      .select()
      .from(propuestaSaber)
      .where(eq(propuestaSaber.id, propuestaId))
      .limit(1);
    if (prop === undefined) {
      throw new NotFoundException(`propuesta de saber ${String(propuestaId)} no encontrada`);
    }
    const prog = await this.programa.programaO404(prop.programaAnualId);
    await this.programa.exigirDuenoPrograma(usuario, prog);
    if (prop.estadoRevision !== 'pendiente') {
      throw new ConflictException(
        `la propuesta ${String(propuestaId)} ya está resuelta (estado ${prop.estadoRevision})`,
      );
    }

    if (data.accion === 'vincular') {
      if (data.saberId === undefined) {
        throw new BadRequestException('saberId es requerido para vincular la propuesta');
      }
      const [saberOk] = await this.db
        .select({ id: saber.id })
        .from(saber)
        .where(and(eq(saber.id, data.saberId), eq(saber.programaAnualId, prop.programaAnualId)))
        .limit(1);
      if (saberOk === undefined) {
        throw new UnprocessableEntityException(
          `el saber ${String(data.saberId)} no pertenece al programa anual de la propuesta`,
        );
      }
      const [resuelta] = await this.db
        .update(propuestaSaber)
        .set({ saberId: data.saberId, estadoRevision: 'incorporada', updatedAt: new Date() })
        .where(eq(propuestaSaber.id, propuestaId))
        .returning();
      return resuelta as typeof propuestaSaber.$inferSelect;
    }

    // accion 'crear': alta del saber nuevo a NIVEL PROGRAMA (S1 de R2.1.1)
    // con el texto de la propuesta; la unidad destino elegida por quien
    // resuelve (mismo programa) aporta sus TEMAS: el saber se vincula a
    // todos (misma traducción unidad→temas que la migración 0004, unidad_id
    // queda null).
    if (data.unidadId === undefined) {
      throw new BadRequestException('unidadId es requerido para crear el saber desde la propuesta');
    }
    await this.exigirUnidadDePrograma(
      data.unidadId,
      prop.programaAnualId,
      `la unidad ${String(data.unidadId)} no pertenece al programa anual de la propuesta`,
    );
    const temasDeLaUnidad = await this.idsTemasDeUnidad(data.unidadId);

    try {
      return await this.db.transaction(async (tx) => {
        const identificador = await this.siguienteIdentificador(tx);
        const [nuevo] = await tx
          .insert(saber)
          .values({
            programaAnualId: prop.programaAnualId,
            identificadorEstable: identificador,
            texto: prop.texto,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const filaSaber = nuevo as typeof saber.$inferSelect;
        await this.vincularTemas(tx, filaSaber.id, temasDeLaUnidad);
        const [resuelta] = await tx
          .update(propuestaSaber)
          .set({ saberId: filaSaber.id, estadoRevision: 'incorporada', updatedAt: new Date() })
          .where(eq(propuestaSaber.id, propuestaId))
          .returning();
        return resuelta as typeof propuestaSaber.$inferSelect;
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * Identificador estable siguiente: 'S' + máximo sufijo numérico existente
   * + 1, con ceros a 4 dígitos (esquema documentado en el encabezado de la
   * clase). Los identificadores no numéricos (importaciones futuras) no
   * participan del conteo.
   */
  private async siguienteIdentificador(cliente: Cliente = this.db): Promise<string> {
    const [fila] = await cliente
      .select({
        maximo: sql<
          number | null
        >`max(substring(${saber.identificadorEstable} from 2)::int)`,
      })
      .from(saber)
      .where(sql`${saber.identificadorEstable} ~ '^S[0-9]+$'`);
    const siguiente = (fila?.maximo ?? 0) + 1;
    return `S${String(siguiente).padStart(4, '0')}`;
  }

  /**
   * Programa anual de la comisión (materia+año+ciclo, ADR 0011); null si
   * la materia y año todavía no tienen programa cargado.
   */
  private async programaAnualDeComision(
    comisionId: number,
  ): Promise<{ id: number } | null> {
    const ctx = await this.curso.contextoComision(comisionId);
    const [prog] = await this.db
      .select({ id: programaAnual.id })
      .from(programaAnual)
      .where(
        and(
          eq(programaAnual.materiaId, ctx.materiaId),
          eq(programaAnual.cursoId, ctx.cursoId),
          eq(programaAnual.cicloLectivoId, ctx.cicloLectivoId),
        ),
      )
      .limit(1);
    return prog ?? null;
  }

  /** Unidad del programa anual indicado; 422 con el mensaje dado si no
   * pertenece a él. */
  private async exigirUnidadDePrograma(
    unidadId: number,
    programaAnualId: number,
    mensaje: string,
  ): Promise<void> {
    const [unidadDestino] = await this.db
      .select({ id: unidad.id })
      .from(unidad)
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .where(and(eq(unidad.id, unidadId), eq(programaBloque.programaAnualId, programaAnualId)))
      .limit(1);
    if (unidadDestino === undefined) {
      throw new UnprocessableEntityException(mensaje);
    }
  }

  /**
   * Temas del programa anual indicado (S1 de R2.1.1): valida que TODOS los
   * ids pertenezcan al programa y responde 422 listando los ofensores.
   */
  private async exigirTemasDePrograma(
    temaIds: number[],
    programaAnualId: number,
  ): Promise<void> {
    const validos = await this.db
      .select({ id: tema.id })
      .from(tema)
      .innerJoin(unidad, eq(tema.unidadId, unidad.id))
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .where(and(inArray(tema.id, temaIds), eq(programaBloque.programaAnualId, programaAnualId)));
    const validosIds = new Set(validos.map((v) => v.id));
    const fuera = temaIds.filter((id) => !validosIds.has(id));
    if (fuera.length > 0) {
      throw new UnprocessableEntityException(
        `los temas ${fuera.join(', ')} no pertenecen al programa anual ${String(programaAnualId)}`,
      );
    }
  }

  /** Ids de todos los temas de la unidad, orden natural (orden, id). */
  private async idsTemasDeUnidad(unidadId: number): Promise<number[]> {
    const filas = await this.db
      .select({ id: tema.id })
      .from(tema)
      .where(eq(tema.unidadId, unidadId))
      .orderBy(asc(tema.orden), asc(tema.id));
    return filas.map((f) => f.id);
  }

  /**
   * Inserta los vínculos tema_saber (ya validados contra el programa) y
   * devuelve los temas con su nombre, en orden natural.
   */
  private async vincularTemas(
    cliente: Cliente,
    saberId: number,
    temaIds: number[],
  ): Promise<TemaRef[]> {
    if (temaIds.length === 0) {
      return [];
    }
    await cliente
      .insert(temaSaber)
      .values(temaIds.map((temaId) => ({ temaId, saberId })));
    return cliente
      .select({ id: tema.id, nombre: tema.nombre })
      .from(tema)
      .where(inArray(tema.id, temaIds))
      .orderBy(asc(tema.orden), asc(tema.id));
  }

  /** Temas vigentes del saber (vínculos tema_saber), orden natural. */
  private async temasDeSaber(cliente: Cliente, saberId: number): Promise<TemaRef[]> {
    return cliente
      .select({ id: tema.id, nombre: tema.nombre })
      .from(temaSaber)
      .innerJoin(tema, eq(temaSaber.temaId, tema.id))
      .where(eq(temaSaber.saberId, saberId))
      .orderBy(asc(tema.orden), asc(tema.id));
  }

  /**
   * Vista del saber en las respuestas de escritura (S1 + S3): el alias
   * `prioritario` acompaña a nodalMinimo («saber prioritario (antes nodal
   * mínimo)»); unidadId es la columna legacy (null en los saberes nuevos).
   */
  private aSaberVista(fila: typeof saber.$inferSelect, temas: TemaRef[]): SaberVista {
    return {
      id: fila.id,
      identificadorEstable: fila.identificadorEstable,
      texto: fila.texto,
      nodalMinimo: fila.nodalMinimo,
      prioritario: fila.nodalMinimo,
      revisionActual: fila.revisionActual,
      unidadId: fila.unidadId,
      temas,
    };
  }
}

/** Tema del vínculo tema_saber tal como se expone en la API (S1). */
export interface TemaRef {
  id: number;
  nombre: string;
}

/**
 * Fila cruda del catálogo de la comisión (S1 de R2.1.1): una por (bloque,
 * unidad, tema) + una por vínculo tema_saber; saber/comisionSaberId null en
 * temas sin saberes.
 */
export interface FilaCatalogoTema {
  programaBloqueId: number;
  bloqueOrden: number;
  bloqueCodigo: string;
  bloqueNombre: string;
  cuatrimestre: number;
  unidadId: number;
  unidadNombre: string;
  letraJerarquia: string | null;
  unidadOrden: number;
  temaId: number;
  temaNombre: string;
  temaNumeroJerarquia: number | null;
  temaOrden: number;
  saberId: number | null;
  comisionSaberId: number | null;
  identificadorEstable: string | null;
  texto: string | null;
  nodalMinimo: boolean | null;
  revisionActual: number | null;
}

/** Saber del catálogo sin vínculo a temas (lista plana `sinTema`). */
export interface FilaSaberCatalogo {
  saberId: number;
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  revisionActual: number;
}

/** Saber del listado del programa (GET /programas/:id/saberes, S1). */
export interface SaberListado {
  id: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  /** Alias de nodalMinimo (S3: «saber prioritario (antes nodal mínimo)»). */
  prioritario: boolean;
  revisionActual: number;
  temas: TemaRef[];
}

/** Respuesta de escritura del saber (POST/PATCH): listado + unidadId legacy. */
export interface SaberVista extends SaberListado {
  unidadId: number | null;
}

/** T3 (S6): propuesta de saber tal como la ve el dueño del programa. */
export interface PropuestaSaberVista {
  id: number;
  texto: string;
  origen: string;
  estadoRevision: string;
  autor: { id: number; nombre: string; apellido: string };
  temaId: number | null;
  temaNombre: string | null;
  saberId: number | null;
  saberIdentificadorEstable: string | null;
  createdAt: Date;
}

/** Saber del catálogo de la comisión (S1 de R2.1.1, por tema). */
export interface SaberCatalogo {
  id: number;
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  /** Alias de nodalMinimo (S3: «saber prioritario (antes nodal mínimo)»). */
  prioritario: boolean;
  revisionActual: number;
}

/**
 * Árbol del catálogo: bloque → unidad → temas → saberes (S1 de R2.1.1).
 * Genérico en el payload del saber para que el catálogo y la trayectoria
 * (que agrega estado) compartan el armado.
 */
export interface ArbolTemas<TSaber> {
  bloques: Array<{
    /** programa_bloque.id (lo que la clase/evaluación declara). */
    id: number;
    codigo: string;
    nombre: string;
    cuatrimestre: number;
    unidades: Array<{
      id: number;
      nombre: string;
      letraJerarquia: string | null;
      orden: number;
      temas: Array<{
        id: number;
        nombre: string;
        numeroJerarquia: number | null;
        orden: number;
        saberes: TSaber[];
      }>;
    }>;
  }>;
}

export interface CatalogoComision extends ArbolTemas<SaberCatalogo> {
  comisionId: number;
  programa: { id: number } | null;
  /** Saberes del catálogo sin vínculo a ningún tema (S1). */
  sinTema: SaberCatalogo[];
}

/** Fila con saber (del catálogo por temas o de la lista sinTema) → vista. */
function filaSaberCatalogo(f: FilaSaberCatalogo): SaberCatalogo {
  return {
    id: f.saberId,
    comisionSaberId: f.comisionSaberId,
    identificadorEstable: f.identificadorEstable,
    texto: f.texto,
    nodalMinimo: f.nodalMinimo,
    prioritario: f.nodalMinimo,
    revisionActual: f.revisionActual,
  };
}

/**
 * Agrupa las filas del catálogo en bloques → unidades → temas → saberes
 * (S1 de R2.1.1). Un saber vinculado a varios temas aparece una vez POR
 * TEMA (único seguimiento por (matrícula, comision_saber), L2); los temas
 * sin saberes quedan con saberes: [].
 */
export function agruparCatalogoPorTemas<TSaber>(
  filas: FilaCatalogoTema[],
  saberDe: (f: FilaCatalogoTema) => TSaber,
): ArbolTemas<TSaber> {
  const bloques = new Map<number, ArbolTemas<TSaber>['bloques'][number]>();
  const unidades = new Map<number, ArbolTemas<TSaber>['bloques'][number]['unidades'][number]>();
  const temas = new Map<number, ArbolTemas<TSaber>['bloques'][number]['unidades'][number]['temas'][number]>();
  for (const f of filas) {
    let bloque = bloques.get(f.programaBloqueId);
    if (bloque === undefined) {
      bloque = {
        id: f.programaBloqueId,
        codigo: f.bloqueCodigo,
        nombre: f.bloqueNombre,
        cuatrimestre: f.cuatrimestre,
        unidades: [],
      };
      bloques.set(f.programaBloqueId, bloque);
    }
    let unidadDestino = unidades.get(f.unidadId);
    if (unidadDestino === undefined) {
      unidadDestino = {
        id: f.unidadId,
        nombre: f.unidadNombre,
        letraJerarquia: f.letraJerarquia,
        orden: f.unidadOrden,
        temas: [],
      };
      unidades.set(f.unidadId, unidadDestino);
      bloque.unidades.push(unidadDestino);
    }
    let tema = temas.get(f.temaId);
    if (tema === undefined) {
      tema = {
        id: f.temaId,
        nombre: f.temaNombre,
        numeroJerarquia: f.temaNumeroJerarquia,
        orden: f.temaOrden,
        saberes: [],
      };
      temas.set(f.temaId, tema);
      unidadDestino.temas.push(tema);
    }
    if (f.saberId !== null && f.comisionSaberId !== null) {
      const tema = temas.get(f.temaId);
      if (tema !== undefined) {
        tema.saberes.push(saberDe(f));
      }
    }
  }
  return { bloques: [...bloques.values()] };
}

/** Compara claves de posición (bloque, unidad, tema) lexicográficamente. */
function comparaClaves(a: number[], b: number[]): number {
  for (let i = 0; i < a.length && i < b.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) {
      return x - y;
    }
  }
  return a.length - b.length;
}
