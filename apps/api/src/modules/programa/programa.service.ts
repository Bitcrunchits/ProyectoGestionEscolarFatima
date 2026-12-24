import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import { bloqueContenido, programaAnual, programaBloque, tema, unidad } from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { traducirErrorPg } from '../../common/db-errors';
import type {
  CrearPrograma,
  CrearProgramaBloque,
  CrearTema,
  CrearUnidad,
} from './programa.dto';

/**
 * S1/S2: catálogo de programa (DER §5-§6; ADR 0011). Bloques de contenidos y
 * programa anual compartido por materia+año del ciclo lectivo, con la
 * jerarquía programa_bloque → unidad → tema. Escritura desde controladores
 * con @Roles(ADMIN, PRECEPTORIA); la unicidad violada (23505) y el FK
 * restrict en uso (23503) se traducen a 409 problem+json.
 */
@Injectable()
export class ProgramaService {
  readonly bloquesContenido: CrudTabla<typeof bloqueContenido>;
  readonly unidades: CrudTabla<typeof unidad>;
  readonly temas: CrudTabla<typeof tema>;
  private readonly db: Database;

  constructor(@Inject(DB) db: Database) {
    this.db = db;
    this.bloquesContenido = new CrudTabla(db, bloqueContenido, {
      nombreRecurso: 'bloque de contenidos',
    });
    this.unidades = new CrudTabla(db, unidad, { nombreRecurso: 'unidad' });
    this.temas = new CrudTabla(db, tema, { nombreRecurso: 'tema' });
  }

  /**
   * S1: bloques de contenidos, paginados y filtrables por ciclo lectivo y
   * cuatrimestre (el catálogo se consulta por año). Orden determinista por id.
   */
  async listarBloques(
    page: number,
    pageSize: number,
    filtros: { cicloLectivoId?: number; cuatrimestre?: number },
  ): Promise<{ data: Array<typeof bloqueContenido.$inferSelect>; total: number }> {
    const condiciones = [
      filtros.cicloLectivoId === undefined
        ? undefined
        : eq(bloqueContenido.cicloLectivoId, filtros.cicloLectivoId),
      filtros.cuatrimestre === undefined
        ? undefined
        : eq(bloqueContenido.cuatrimestre, filtros.cuatrimestre),
    ].filter((c) => c !== undefined);
    const where = condiciones.length > 0 ? and(...condiciones) : undefined;

    const data = await this.db
      .select()
      .from(bloqueContenido)
      .where(where)
      .orderBy(asc(bloqueContenido.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(bloqueContenido)
      .where(where);
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * S2: alta del programa anual compartido (ADR 0011). La unicidad
   * materia+curso+ciclo (invariante 11, programa_anual_materia_curso_ciclo_uq)
   * la responde la base como 409; FK inexistente como 400 amigable.
   */
  async crearPrograma(
    data: CrearPrograma,
  ): Promise<typeof programaAnual.$inferSelect> {
    try {
      const [nuevo] = await this.db
        .insert(programaAnual)
        .values({
          materiaId: data.materiaId,
          cursoId: data.cursoId,
          cicloLectivoId: data.cicloLectivoId,
          versionReferencia: data.versionReferencia ?? null,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return nuevo as typeof programaAnual.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S2: programas anuales, paginados y filtrables por materia, curso y ciclo
   * lectivo (la web de configuración consulta por año).
   */
  async listarProgramas(
    page: number,
    pageSize: number,
    filtros: { materiaId?: number; cursoId?: number; cicloLectivoId?: number },
  ): Promise<{ data: Array<typeof programaAnual.$inferSelect>; total: number }> {
    const condiciones = [
      filtros.materiaId === undefined ? undefined : eq(programaAnual.materiaId, filtros.materiaId),
      filtros.cursoId === undefined ? undefined : eq(programaAnual.cursoId, filtros.cursoId),
      filtros.cicloLectivoId === undefined
        ? undefined
        : eq(programaAnual.cicloLectivoId, filtros.cicloLectivoId),
    ].filter((c) => c !== undefined);
    const where = condiciones.length > 0 ? and(...condiciones) : undefined;

    const data = await this.db
      .select()
      .from(programaAnual)
      .where(where)
      .orderBy(asc(programaAnual.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(programaAnual)
      .where(where);
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * S2: detalle del programa anual con su jerarquía completa
   * programa_bloque → unidad → tema (tres consultas, sin N+1 por fila).
   */
  async detallePrograma(id: number): Promise<DetallePrograma> {
    const [prog] = await this.db
      .select()
      .from(programaAnual)
      .where(eq(programaAnual.id, id))
      .limit(1);
    if (prog === undefined) {
      throw new NotFoundException(`programa anual ${String(id)} no encontrado`);
    }
    return { programa: prog, bloques: await this.bloquesDePrograma(prog.id) };
  }

  /** Jerarquía bloques → unidades → temas de un programa anual. */
  private async bloquesDePrograma(programaAnualId: number): Promise<BloquePrograma[]> {
    const pbs = await this.db
      .select({
        id: programaBloque.id,
        orden: programaBloque.orden,
        bloqueContenidoId: bloqueContenido.id,
        cicloLectivoId: bloqueContenido.cicloLectivoId,
        cicloFormativo: bloqueContenido.cicloFormativo,
        cuatrimestre: bloqueContenido.cuatrimestre,
        codigo: bloqueContenido.codigo,
        nombre: bloqueContenido.nombre,
      })
      .from(programaBloque)
      .innerJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .where(eq(programaBloque.programaAnualId, programaAnualId))
      .orderBy(asc(programaBloque.orden), asc(programaBloque.id));
    if (pbs.length === 0) {
      return [];
    }

    const unidadesFilas = await this.db
      .select()
      .from(unidad)
      .where(
        inArray(
          unidad.programaBloqueId,
          pbs.map((p) => p.id),
        ),
      )
      .orderBy(asc(unidad.orden), asc(unidad.id));
    const temasFilas =
      unidadesFilas.length === 0
        ? []
        : await this.db
            .select()
            .from(tema)
            .where(
              inArray(
                tema.unidadId,
                unidadesFilas.map((u) => u.id),
              ),
            )
            .orderBy(asc(tema.orden), asc(tema.id));

    const temasPorUnidad = new Map<number, Array<typeof tema.$inferSelect>>();
    for (const t of temasFilas) {
      const lista = temasPorUnidad.get(t.unidadId) ?? [];
      lista.push(t);
      temasPorUnidad.set(t.unidadId, lista);
    }

    return pbs.map((p) => ({
      id: p.id,
      orden: p.orden,
      bloqueContenido: {
        id: p.bloqueContenidoId,
        cicloLectivoId: p.cicloLectivoId,
        cicloFormativo: p.cicloFormativo,
        cuatrimestre: p.cuatrimestre,
        codigo: p.codigo,
        nombre: p.nombre,
      },
      unidades: unidadesFilas
        .filter((u) => u.programaBloqueId === p.id)
        .map((u) => ({
          id: u.id,
          nombre: u.nombre,
          letraJerarquia: u.letraJerarquia,
          orden: u.orden,
          temas: (temasPorUnidad.get(u.id) ?? []).map((t) => ({
            id: t.id,
            nombre: t.nombre,
            numeroJerarquia: t.numeroJerarquia,
            orden: t.orden,
          })),
        })),
    }));
  }

  /**
   * S2: habilita un bloque de contenidos en el programa (programa_bloque).
   * 404 amigable si el programa o el bloque no existen; el par repetido
   * (programa, bloque) responde 409 programa_bloque_programa_bloque_contenido_uq.
   */
  async activarBloque(
    programaId: number,
    data: CrearProgramaBloque,
  ): Promise<typeof programaBloque.$inferSelect> {
    const [prog] = await this.db
      .select({ id: programaAnual.id })
      .from(programaAnual)
      .where(eq(programaAnual.id, programaId))
      .limit(1);
    if (prog === undefined) {
      throw new NotFoundException(`programa anual ${String(programaId)} no encontrado`);
    }
    const [bloque] = await this.db
      .select({ id: bloqueContenido.id })
      .from(bloqueContenido)
      .where(eq(bloqueContenido.id, data.bloqueContenidoId))
      .limit(1);
    if (bloque === undefined) {
      throw new NotFoundException(
        `bloque de contenidos ${String(data.bloqueContenidoId)} no encontrado`,
      );
    }

    try {
      const [nuevo] = await this.db
        .insert(programaBloque)
        .values({
          programaAnualId: programaId,
          bloqueContenidoId: data.bloqueContenidoId,
          orden: data.orden ?? 0,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return nuevo as typeof programaBloque.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S2: deshabilita un bloque del programa. Si el programa_bloque tiene
   * unidades, el FK restrict responde 409 «recurso en uso» (23503).
   */
  async quitarBloque(programaId: number, programaBloqueId: number): Promise<void> {
    const [pb] = await this.db
      .select({ id: programaBloque.id })
      .from(programaBloque)
      .where(
        and(eq(programaBloque.id, programaBloqueId), eq(programaBloque.programaAnualId, programaId)),
      )
      .limit(1);
    if (pb === undefined) {
      throw new NotFoundException(
        `programa_bloque ${String(programaBloqueId)} no encontrado en el programa ${String(programaId)}`,
      );
    }
    try {
      await this.db.delete(programaBloque).where(eq(programaBloque.id, programaBloqueId));
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S2: unidad dentro de un programa_bloque (DER §6). 404 amigable si el
   * programa_bloque no existe; la FK unidad→programa_bloque queda cubierta
   * por la validación previa y por clase_unidad_bloque_fk en base.
   */
  async crearUnidad(
    programaBloqueId: number,
    data: CrearUnidad,
  ): Promise<typeof unidad.$inferSelect> {
    const [pb] = await this.db
      .select({ id: programaBloque.id })
      .from(programaBloque)
      .where(eq(programaBloque.id, programaBloqueId))
      .limit(1);
    if (pb === undefined) {
      throw new NotFoundException(`programa_bloque ${String(programaBloqueId)} no encontrado`);
    }
    try {
      const [nueva] = await this.db
        .insert(unidad)
        .values({
          programaBloqueId,
          nombre: data.nombre,
          letraJerarquia: data.letraJerarquia ?? null,
          orden: data.orden ?? 0,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return nueva as typeof unidad.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /** S2: tema dentro de una unidad. Nombre repetido → 409 tema_unidad_nombre_uq. */
  async crearTema(unidadId: number, data: CrearTema): Promise<typeof tema.$inferSelect> {
    const [un] = await this.db
      .select({ id: unidad.id })
      .from(unidad)
      .where(eq(unidad.id, unidadId))
      .limit(1);
    if (un === undefined) {
      throw new NotFoundException(`unidad ${String(unidadId)} no encontrada`);
    }
    try {
      const [nuevo] = await this.db
        .insert(tema)
        .values({
          unidadId,
          nombre: data.nombre,
          numeroJerarquia: data.numeroJerarquia ?? null,
          orden: data.orden ?? 0,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return nuevo as typeof tema.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }
}

export interface TemaPrograma {
  id: number;
  nombre: string;
  numeroJerarquia: number | null;
  orden: number;
}

export interface UnidadPrograma {
  id: number;
  nombre: string;
  letraJerarquia: string | null;
  orden: number;
  temas: TemaPrograma[];
}

export interface BloquePrograma {
  id: number;
  orden: number;
  bloqueContenido: {
    id: number;
    cicloLectivoId: number;
    cicloFormativo: string;
    cuatrimestre: number;
    codigo: string;
    nombre: string;
  };
  unidades: UnidadPrograma[];
}

export interface DetallePrograma {
  programa: typeof programaAnual.$inferSelect;
  bloques: BloquePrograma[];
}
