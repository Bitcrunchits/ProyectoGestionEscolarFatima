import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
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
  ResolverPropuesta,
} from './saberes.dto';

/** Tipo del cliente dentro de una transacción Drizzle (mismos builders). */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Cliente = Database | Tx;

/**
 * T1 (S1, S7; L1/L2): catálogo de saberes. El saber cuelga de la UNIDAD
 * (decisión del usuario, desvía del DER v9 §5): lo crea/edita/borra el
 * DOCENTE dueño del programa (exigirDuenoPrograma vía unidad → programa,
 * 403 'no dictás esta materia en este año/ciclo') o ADMIN. El
 * identificador estable se genera en el servicio y NUNCA cambia (DER §5,
 * invariante 10); programa_anual_id se deriva del programa de la unidad.
 * Tema_saber queda intacta y sin uso (S7: re-vínculo futuro).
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
   * S1 (L1): alta de saber en la unidad. El docente dueño del programa de la
   * unidad (o ADMIN); programa_anual_id se DERIVA del programa de la unidad
   * (todo input de cliente se ignora); revision_actual nace en 1. La unidad
   * pertenece por construcción al programa resuelto (unidad →
   * programa_bloque → programa_anual).
   */
  async crearSaber(
    usuario: UsuarioAutenticado,
    unidadId: number,
    data: CrearSaber,
  ): Promise<typeof saber.$inferSelect> {
    const prog = await this.programa.programaDeUnidad(unidadId);
    await this.programa.exigirDuenoPrograma(usuario, prog);
    const identificador = await this.siguienteIdentificador(this.db);
    try {
      const [nuevo] = await this.db
        .insert(saber)
        .values({
          programaAnualId: prog.id,
          unidadId,
          identificadorEstable: identificador,
          texto: data.texto,
          nodalMinimo: data.nodalMinimo ?? false,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return nuevo as typeof saber.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S1: saberes del programa anual, lista plana con la unidad de cada uno
   * (lectura para cualquier usuario autenticado). Orden natural:
   * bloque → unidad → saber.
   */
  async listarSaberesDePrograma(programaId: number): Promise<SaberConUnidad[]> {
    await this.programa.programaO404(programaId);
    const filas = await this.db
      .select({
        id: saber.id,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
        nodalMinimo: saber.nodalMinimo,
        revisionActual: saber.revisionActual,
        unidadId: unidad.id,
        unidadNombre: unidad.nombre,
      })
      .from(saber)
      .innerJoin(unidad, eq(saber.unidadId, unidad.id))
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .where(eq(saber.programaAnualId, programaId))
      .orderBy(asc(programaBloque.orden), asc(programaBloque.id), asc(unidad.orden), asc(unidad.id), asc(saber.id));
    return filas.map((f) => ({
      id: f.id,
      identificadorEstable: f.identificadorEstable,
      texto: f.texto,
      nodalMinimo: f.nodalMinimo,
      revisionActual: f.revisionActual,
      unidad: { id: f.unidadId, nombre: f.unidadNombre },
    }));
  }

  /**
   * S7 (L2, DER §5): edición flexible del saber — texto, marca nodal y
   * unidad destino (dentro del MISMO programa anual; 422 en caso
   * contrario). El identificador estable no se toca (invariante 10). Cambiar
   * el texto incrementa revision_actual (+1): número de revisión como rastro
   * mínimo; una tabla de historial completa queda para una feature posterior
   * (nota del DER §5).
   */
  async actualizarSaber(
    usuario: UsuarioAutenticado,
    id: number,
    data: ActualizarSaber,
  ): Promise<typeof saber.$inferSelect> {
    const actual = await this.saberes.detalle(id);
    const prog = await this.programa.programaO404(actual.programaAnualId);
    await this.programa.exigirDuenoPrograma(usuario, prog);

    if (data.unidadId !== undefined) {
      await this.exigirUnidadDePrograma(
        data.unidadId,
        actual.programaAnualId,
        `la unidad ${String(data.unidadId)} no pertenece al programa anual del saber`,
      );
    }

    const cambios: Partial<typeof saber.$inferInsert> = {};
    if (data.texto !== undefined) cambios.texto = data.texto;
    if (data.nodalMinimo !== undefined) cambios.nodalMinimo = data.nodalMinimo;
    if (data.unidadId !== undefined) cambios.unidadId = data.unidadId;
    if (data.texto !== undefined && data.texto !== actual.texto) {
      cambios.revisionActual = actual.revisionActual + 1;
    }
    return this.saberes.actualizar(id, cambios);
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
   * T1: catálogo de saberes de la comisión — «el catálogo de saberes de la
   * comisión» que consumirán la matriz (evaluaciones) y el seguimiento.
   * Lectura para el docente de la comisión o Preceptoría (ADR 0008:
   * consulta habilitada, mismo criterio que el resto de la comisión). Garantiza la
   * provisión de comision_saber (idempotente) y devuelve bloques →
   * unidades → saberes con el comisionSaberId.
   */
  async catalogoDeComision(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<CatalogoComision> {
    await this.curso.comisionO404(comisionId);
    await this.curso.exigirLecturaComision(usuario, comisionId);
    const programaId = await this.asegurarComisionSaber(this.db, comisionId);
    if (programaId === null) {
      return { comisionId, programa: null, bloques: [] };
    }

    const filas = await this.filasCatalogo(this.db, comisionId);
    return agruparCatalogo(comisionId, programaId, filas);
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

  /** Filas del catálogo de la comisión: bloque → unidad → saber (+ estado). */
  async filasCatalogo(cliente: Cliente, comisionId: number): Promise<FilaCatalogo[]> {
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
        saberId: saber.id,
        identificadorEstable: saber.identificadorEstable,
        texto: saber.texto,
        nodalMinimo: saber.nodalMinimo,
        revisionActual: saber.revisionActual,
        comisionSaberId: comisionSaber.id,
      })
      .from(comisionSaber)
      .innerJoin(saber, eq(comisionSaber.saberId, saber.id))
      .innerJoin(unidad, eq(saber.unidadId, unidad.id))
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .innerJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .where(eq(comisionSaber.comisionId, comisionId))
      .orderBy(
        asc(programaBloque.orden),
        asc(programaBloque.id),
        asc(unidad.orden),
        asc(unidad.id),
        asc(saber.id),
      );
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

    // accion 'crear': alta del saber nuevo con el texto de la propuesta,
    // en la unidad destino elegida por quien resuelve (mismo programa).
    if (data.unidadId === undefined) {
      throw new BadRequestException('unidadId es requerido para crear el saber desde la propuesta');
    }
    await this.exigirUnidadDePrograma(
      data.unidadId,
      prop.programaAnualId,
      `la unidad ${String(data.unidadId)} no pertenece al programa anual de la propuesta`,
    );

    try {
      return await this.db.transaction(async (tx) => {
        const identificador = await this.siguienteIdentificador(tx);
        const [nuevo] = await tx
          .insert(saber)
          .values({
            programaAnualId: prop.programaAnualId,
            unidadId: data.unidadId as number,
            identificadorEstable: identificador,
            texto: prop.texto,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const filaSaber = nuevo as typeof saber.$inferSelect;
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
}

/** Fila cruda del catálogo de la comisión (bloque → unidad → saber). */
export interface FilaCatalogo {
  programaBloqueId: number;
  bloqueOrden: number;
  bloqueCodigo: string;
  bloqueNombre: string;
  cuatrimestre: number;
  unidadId: number;
  unidadNombre: string;
  letraJerarquia: string | null;
  unidadOrden: number;
  saberId: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  revisionActual: number;
  comisionSaberId: number;
}

export interface SaberConUnidad {
  id: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  revisionActual: number;
  unidad: { id: number; nombre: string };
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

export interface CatalogoComision {
  comisionId: number;
  programa: { id: number } | null;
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
      saberes: Array<{
        id: number;
        comisionSaberId: number;
        identificadorEstable: string;
        texto: string;
        nodalMinimo: boolean;
        revisionActual: number;
      }>;
    }>;
  }>;
}

/** Agrupa las filas del catálogo en bloques → unidades → saberes. */
export function agruparCatalogo(
  comisionId: number,
  programaId: number | null,
  filas: FilaCatalogo[],
): CatalogoComision {
  const bloques = new Map<number, CatalogoComision['bloques'][number]>();
  const unidades = new Map<number, CatalogoComision['bloques'][number]['unidades'][number]>();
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
        saberes: [],
      };
      unidades.set(f.unidadId, unidadDestino);
      bloque.unidades.push(unidadDestino);
    }
    unidadDestino.saberes.push({
      id: f.saberId,
      comisionSaberId: f.comisionSaberId,
      identificadorEstable: f.identificadorEstable,
      texto: f.texto,
      nodalMinimo: f.nodalMinimo,
      revisionActual: f.revisionActual,
    });
  }
  return { comisionId, programa: programaId === null ? null : { id: programaId }, bloques: [...bloques.values()] };
}
