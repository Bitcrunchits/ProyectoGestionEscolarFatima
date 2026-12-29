import {
  Inject,
  Injectable,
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
  saber,
  unidad,
} from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { traducirErrorPg } from '../../common/db-errors';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';
import { ProgramaService } from '../programa/programa.service';
import type { ActualizarSaber, CrearSaber } from './saberes.dto';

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
    const identificador = await this.siguienteIdentificador();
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
      const [unidadDestino] = await this.db
        .select({ id: unidad.id })
        .from(unidad)
        .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
        .where(and(eq(unidad.id, data.unidadId), eq(programaBloque.programaAnualId, actual.programaAnualId)))
        .limit(1);
      if (unidadDestino === undefined) {
        throw new UnprocessableEntityException(
          `la unidad ${String(data.unidadId)} no pertenece al programa anual del saber`,
        );
      }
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
    const ctx = await this.curso.contextoComision(comisionId);
    const [prog] = await cliente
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
    if (prog === undefined) {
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

  /**
   * Identificador estable siguiente: 'S' + máximo sufijo numérico existente
   * + 1, con ceros a 4 dígitos (esquema documentado en el encabezado de la
   * clase). Los identificadores no numéricos (importaciones futuras) no
   * participan del conteo.
   */
  private async siguienteIdentificador(): Promise<string> {
    const [fila] = await this.db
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
