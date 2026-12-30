import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { ROLES } from '@fatima/shared';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  asignacionDocente,
  bloqueContenido,
  cicloFormativo,
  cicloLectivo,
  comision,
  curso,
  division,
  programaAnual,
  programaBloque,
  saber,
  tema,
  temaSaber,
  turno,
  unidad,
} from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { traducirErrorPg } from '../../common/db-errors';
import { siguienteIdentificadorSaber } from '../../common/identificador-saber';
import { hoyISO } from '../../common/fechas';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';
import type {
  CrearPrograma,
  CrearProgramaBloque,
  CrearTema,
  CrearUnidad,
  ImportarPrograma,
} from './programa.dto';

/** Contexto del programa anual que la propiedad del docente exige (S2). */
type ContextoPrograma = { materiaId: number; divisionId: number; cicloLectivoId: number };

/**
 * S1/S2 (corregido L3): catálogo de programa (DER §5-§6; ADR 0011).
 * Bloques de contenidos: los crea Preceptoría (DER §5). El programa anual
 * (y su jerarquía programa_bloque → unidad → tema) lo crea/edita el
 * DOCENTE de la materia desde «Configuración de materias» (DER §5); ADMIN
 * también puede; Preceptoría NO. El controlador filtra el rol y el servicio
 * exige además asignación vigente (materia + curso + ciclo) para el docente;
 * la unicidad violada (23505) y el FK restrict en uso (23503) se traducen a
 * 409 problem+json.
 */
@Injectable()
export class ProgramaService {
  readonly bloquesContenido: CrudTabla<typeof bloqueContenido>;
  readonly unidades: CrudTabla<typeof unidad>;
  readonly temas: CrudTabla<typeof tema>;
  private readonly db: Database;

  constructor(
    @Inject(DB) db: Database,
    private readonly curso: CursoService,
  ) {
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
   * S2 (S3 de config-materias-ajustes): alta del programa anual — uno por
   * materia + DIVISIÓN + ciclo lectivo. La crea el DOCENTE de la materia
   * (o ADMIN). El cuerpo trae divisionId; cursoId se deriva de la división
   * (columna redundante que se mantiene sincronizada). La unicidad
   * materia+división+ciclo (programa_anual_materia_division_ciclo_uq) la
   * responde la base como 409; FK inexistente como 400 amigable.
   */
  async crearPrograma(
    usuario: UsuarioAutenticado,
    data: CrearPrograma,
  ): Promise<typeof programaAnual.$inferSelect> {
    await this.exigirDuenoPrograma(usuario, data);
    const [div] = await this.db
      .select({ cursoId: division.cursoId })
      .from(division)
      .where(eq(division.id, data.divisionId))
      .limit(1);
    if (div === undefined) {
      throw new NotFoundException(`división ${String(data.divisionId)} no encontrada`);
    }
    try {
      const [nuevo] = await this.db
        .insert(programaAnual)
        .values({
          materiaId: data.materiaId,
          divisionId: data.divisionId,
          cursoId: div.cursoId,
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
   * S4 (config-materias-ajustes): importación del programa de OTRA división
   * del mismo materia+año+ciclo a la comisión destino, que no debe tener
   * programa propio. La pide el DOCENTE dueño de la comisión destino (mismo
   * exigirDuenoPrograma) o ADMIN. Copia en UNA transacción: programa_bloque
   * (vínculos al catálogo), unidades, temas, saberes (identificadores S000x
   * NUEVOS, revisión 1) y sus vínculos tema_saber. NO copia
   * comision_saber/seguimientos/columnas: se provisionan desde el programa
   * de cada comisión. Devuelve el programa nuevo; el docente puede editarlo
   * todo después con los endpoints existentes.
   */
  async importarPrograma(
    usuario: UsuarioAutenticado,
    comisionId: number,
    data: ImportarPrograma,
  ): Promise<typeof programaAnual.$inferSelect> {
    const ctxDestino = await this.curso.contextoComision(comisionId);
    await this.exigirDuenoPrograma(usuario, {
      materiaId: ctxDestino.materiaId,
      divisionId: ctxDestino.divisionId,
      cicloLectivoId: ctxDestino.cicloLectivoId,
    });

    const [existente] = await this.db
      .select({ id: programaAnual.id })
      .from(programaAnual)
      .where(
        and(
          eq(programaAnual.materiaId, ctxDestino.materiaId),
          eq(programaAnual.divisionId, ctxDestino.divisionId),
          eq(programaAnual.cicloLectivoId, ctxDestino.cicloLectivoId),
        ),
      )
      .limit(1);
    if (existente !== undefined) {
      throw new ConflictException('la comisión ya tiene programa');
    }

    const ctxOrigen = await this.curso.contextoComision(data.desdeComisionId);
    if (
      ctxOrigen.materiaId !== ctxDestino.materiaId ||
      ctxOrigen.cursoId !== ctxDestino.cursoId ||
      ctxOrigen.cicloLectivoId !== ctxDestino.cicloLectivoId ||
      ctxOrigen.divisionId === ctxDestino.divisionId
    ) {
      throw new UnprocessableEntityException(
        'el programa a importar debe ser de la misma materia y año en otra división',
      );
    }

    const [progOrigen] = await this.db
      .select()
      .from(programaAnual)
      .where(
        and(
          eq(programaAnual.materiaId, ctxOrigen.materiaId),
          eq(programaAnual.divisionId, ctxOrigen.divisionId),
          eq(programaAnual.cicloLectivoId, ctxOrigen.cicloLectivoId),
        ),
      )
      .limit(1);
    if (progOrigen === undefined) {
      throw new UnprocessableEntityException(
        `la comisión ${String(data.desdeComisionId)} no tiene programa`,
      );
    }

    try {
      return await this.db.transaction(async (tx) => {
        const [nuevo] = await tx
          .insert(programaAnual)
          .values({
            materiaId: ctxDestino.materiaId,
            divisionId: ctxDestino.divisionId,
            cursoId: ctxDestino.cursoId,
            cicloLectivoId: ctxDestino.cicloLectivoId,
            versionReferencia: '1',
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const programaNuevo = nuevo as typeof programaAnual.$inferSelect;

        const bloquesOrigen = await tx
          .select()
          .from(programaBloque)
          .where(eq(programaBloque.programaAnualId, progOrigen.id))
          .orderBy(asc(programaBloque.orden), asc(programaBloque.id));
        const unidadesMap = new Map<number, number>();
        const temasMap = new Map<number, number>();
        for (const pb of bloquesOrigen) {
          const [pbCreado] = await tx
            .insert(programaBloque)
            .values({
              programaAnualId: programaNuevo.id,
              bloqueContenidoId: pb.bloqueContenidoId,
              orden: pb.orden,
            })
            .returning();
          // returning() de un INSERT simple siempre trae una fila.
          const pbNuevo = pbCreado as typeof programaBloque.$inferSelect;
          const unidadesOrigen = await tx
            .select()
            .from(unidad)
            .where(eq(unidad.programaBloqueId, pb.id))
            .orderBy(asc(unidad.orden), asc(unidad.id));
          for (const u of unidadesOrigen) {
            const [uNuevaCreada] = await tx
              .insert(unidad)
              .values({
                programaBloqueId: pbNuevo.id,
                nombre: u.nombre,
                letraJerarquia: u.letraJerarquia,
                orden: u.orden,
              })
              .returning();
            const uNueva = uNuevaCreada as typeof unidad.$inferSelect;
            unidadesMap.set(u.id, uNueva.id);
            const temasOrigen = await tx
              .select()
              .from(tema)
              .where(eq(tema.unidadId, u.id))
              .orderBy(asc(tema.orden), asc(tema.id));
            for (const t of temasOrigen) {
              const [tNuevoCreado] = await tx
                .insert(tema)
                .values({
                  unidadId: uNueva.id,
                  nombre: t.nombre,
                  numeroJerarquia: t.numeroJerarquia,
                  orden: t.orden,
                })
                .returning();
              const tNuevo = tNuevoCreado as typeof tema.$inferSelect;
              temasMap.set(t.id, tNuevo.id);
            }
          }
        }

        const saberesOrigen = await tx
          .select()
          .from(saber)
          .where(eq(saber.programaAnualId, progOrigen.id))
          .orderBy(asc(saber.id));
        for (const s of saberesOrigen) {
          const identificador = await siguienteIdentificadorSaber(tx);
          const [sNuevoCreado] = await tx
            .insert(saber)
            .values({
              programaAnualId: programaNuevo.id,
              // Columna legacy: se copia solo si la unidad origen también se
              // copió (se mapea a la nueva); si no, queda null.
              unidadId:
                s.unidadId !== null ? (unidadesMap.get(s.unidadId) ?? null) : null,
              identificadorEstable: identificador,
              texto: s.texto,
              nodalMinimo: s.nodalMinimo,
              revisionActual: 1,
            })
            .returning();
          const sNuevo = sNuevoCreado as typeof saber.$inferSelect;
          const vinculos = await tx
            .select({ temaId: temaSaber.temaId })
            .from(temaSaber)
            .where(eq(temaSaber.saberId, s.id));
          const temasDestino = vinculos
            .map((v) => temasMap.get(v.temaId))
            .filter((t): t is number => t !== undefined);
          if (temasDestino.length > 0) {
            await tx
              .insert(temaSaber)
              .values(temasDestino.map((temaId) => ({ temaId, saberId: sNuevo.id })))
              .onConflictDoNothing();
          }
        }
        return programaNuevo;
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S2: programas anuales, paginados y filtrables por materia, división,
   * curso y ciclo lectivo (la web de configuración consulta por año y
   * división).
   */
  async listarProgramas(
    page: number,
    pageSize: number,
    filtros: {
      materiaId?: number;
      divisionId?: number;
      cursoId?: number;
      cicloLectivoId?: number;
    },
  ): Promise<{ data: Array<typeof programaAnual.$inferSelect>; total: number }> {
    const condiciones = [
      filtros.materiaId === undefined ? undefined : eq(programaAnual.materiaId, filtros.materiaId),
      filtros.divisionId === undefined
        ? undefined
        : eq(programaAnual.divisionId, filtros.divisionId),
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
   * S2 (corregido L3): habilita un bloque de contenidos en el programa
   * (programa_bloque). El bloque lo creó Preceptoría; quien lo adjunta es el
   * docente dueño del programa (o ADMIN). 404 amigable si el programa o el
   * bloque no existen; el par repetido (programa, bloque) responde 409
   * programa_bloque_programa_bloque_contenido_uq.
   */
  async activarBloque(
    usuario: UsuarioAutenticado,
    programaId: number,
    data: CrearProgramaBloque,
  ): Promise<typeof programaBloque.$inferSelect> {
    const prog = await this.programaO404(programaId);
    await this.exigirDuenoPrograma(usuario, prog);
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
   * S2 (corregido L3): deshabilita un bloque del programa — docente dueño
   * (o ADMIN). Si el programa_bloque tiene unidades, el FK restrict
   * responde 409 «recurso en uso» (23503).
   */
  async quitarBloque(
    usuario: UsuarioAutenticado,
    programaId: number,
    programaBloqueId: number,
  ): Promise<void> {
    const prog = await this.programaO404(programaId);
    await this.exigirDuenoPrograma(usuario, prog);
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
   * S2 (corregido L3): unidad dentro de un programa_bloque (DER §6) — la
   * crea el docente dueño del programa (o ADMIN). 404 amigable si el
   * programa_bloque no existe; la FK unidad→programa_bloque queda cubierta
   * por la validación previa y por clase_unidad_bloque_fk en base.
   */
  async crearUnidad(
    usuario: UsuarioAutenticado,
    programaBloqueId: number,
    data: CrearUnidad,
  ): Promise<typeof unidad.$inferSelect> {
    const prog = await this.programaDeProgramaBloque(programaBloqueId);
    await this.exigirDuenoPrograma(usuario, prog);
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

  /**
   * S2 (corregido L3): tema dentro de una unidad — docente dueño (o ADMIN).
   * Nombre repetido → 409 tema_unidad_nombre_uq.
   */
  async crearTema(
    usuario: UsuarioAutenticado,
    unidadId: number,
    data: CrearTema,
  ): Promise<typeof tema.$inferSelect> {
    const prog = await this.programaDeUnidad(unidadId);
    await this.exigirDuenoPrograma(usuario, prog);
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

  /** S2 (corregido L3): edición de unidad — docente dueño (o ADMIN). */
  async actualizarUnidad(
    usuario: UsuarioAutenticado,
    id: number,
    values: Partial<typeof unidad.$inferInsert>,
  ): Promise<typeof unidad.$inferSelect> {
    const prog = await this.programaDeUnidad(id);
    await this.exigirDuenoPrograma(usuario, prog);
    return this.unidades.actualizar(id, values);
  }

  /** S2 (corregido L3): borrado de unidad — docente dueño (o ADMIN). */
  async eliminarUnidad(usuario: UsuarioAutenticado, id: number): Promise<void> {
    const prog = await this.programaDeUnidad(id);
    await this.exigirDuenoPrograma(usuario, prog);
    await this.unidades.eliminar(id);
  }

  /** S2 (corregido L3): edición de tema — docente dueño (o ADMIN). */
  async actualizarTema(
    usuario: UsuarioAutenticado,
    id: number,
    values: Partial<typeof tema.$inferInsert>,
  ): Promise<typeof tema.$inferSelect> {
    const prog = await this.programaDeTema(id);
    await this.exigirDuenoPrograma(usuario, prog);
    return this.temas.actualizar(id, values);
  }

  /** S2 (corregido L3): borrado de tema — docente dueño (o ADMIN). */
  async eliminarTema(usuario: UsuarioAutenticado, id: number): Promise<void> {
    const prog = await this.programaDeTema(id);
    await this.exigirDuenoPrograma(usuario, prog);
    await this.temas.eliminar(id);
  }

  /**
   * S2 (S3 de config-materias-ajustes): propiedad del programa (DER §5
   * «Configuración de materias»). ADMIN siempre; el DOCENTE necesita
   * asignación vigente en una comisión de la MISMA materia, de la MISMA
   * división y del MISMO ciclo lectivo del programa (comisión → división →
   * turno → ciclo lectivo; antes del cambio por división, materia+curso
   * permitía cualquier división del año). Preceptoría no llega: el guard de
   * roles del controlador la corta antes. Público: el módulo saberes lo reutiliza
   * para exigir dueño de unidad/saber (S1, L1).
   */
  async exigirDuenoPrograma(
    usuario: UsuarioAutenticado,
    programa: ContextoPrograma,
  ): Promise<void> {
    if (usuario.rol === ROLES.ADMIN) {
      return;
    }
    const hoy = hoyISO();
    const [asignacion] = await this.db
      .select({ id: asignacionDocente.id })
      .from(asignacionDocente)
      .innerJoin(comision, eq(asignacionDocente.comisionId, comision.id))
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(cicloFormativo.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .where(
        and(
          eq(asignacionDocente.usuarioId, usuario.id),
          eq(comision.materiaId, programa.materiaId),
          eq(division.id, programa.divisionId),
          eq(cicloLectivo.id, programa.cicloLectivoId),
          lte(asignacionDocente.vigenciaDesde, hoy),
          or(
            isNull(asignacionDocente.vigenciaHasta),
            gte(asignacionDocente.vigenciaHasta, hoy),
          ),
        ),
      )
      .limit(1);
    if (asignacion === undefined) {
      throw new ForbiddenException('no dictás esta materia en este año/ciclo');
    }
  }

  /** Programa anual por id; 404 problem+json si no existe.
   * Público: el módulo saberes lo reutiliza (S1, L1). */
  async programaO404(
    programaId: number,
  ): Promise<typeof programaAnual.$inferSelect> {
    const [prog] = await this.db
      .select()
      .from(programaAnual)
      .where(eq(programaAnual.id, programaId))
      .limit(1);
    if (prog === undefined) {
      throw new NotFoundException(`programa anual ${String(programaId)} no encontrado`);
    }
    return prog;
  }

  /** Programa anual padre de un programa_bloque; 404 si no existe. */
  private async programaDeProgramaBloque(
    programaBloqueId: number,
  ): Promise<typeof programaAnual.$inferSelect> {
    const [prog] = await this.db
      .select({ programa: programaAnual })
      .from(programaBloque)
      .innerJoin(programaAnual, eq(programaBloque.programaAnualId, programaAnual.id))
      .where(eq(programaBloque.id, programaBloqueId))
      .limit(1);
    if (prog === undefined) {
      throw new NotFoundException(`programa_bloque ${String(programaBloqueId)} no encontrado`);
    }
    return prog.programa;
  }

  /** Programa anual padre de una unidad; 404 si no existe.
   * Público: el módulo saberes lo reutiliza para derivar el programa de la
   * unidad al crear un saber (S1, L1). */
  async programaDeUnidad(
    unidadId: number,
  ): Promise<typeof programaAnual.$inferSelect> {
    const [prog] = await this.db
      .select({ programa: programaAnual })
      .from(unidad)
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .innerJoin(programaAnual, eq(programaBloque.programaAnualId, programaAnual.id))
      .where(eq(unidad.id, unidadId))
      .limit(1);
    if (prog === undefined) {
      throw new NotFoundException(`unidad ${String(unidadId)} no encontrada`);
    }
    return prog.programa;
  }

  /** Programa anual padre de un tema; 404 si no existe. */
  private async programaDeTema(
    temaId: number,
  ): Promise<typeof programaAnual.$inferSelect> {
    const [prog] = await this.db
      .select({ programa: programaAnual })
      .from(tema)
      .innerJoin(unidad, eq(tema.unidadId, unidad.id))
      .innerJoin(programaBloque, eq(unidad.programaBloqueId, programaBloque.id))
      .innerJoin(programaAnual, eq(programaBloque.programaAnualId, programaAnual.id))
      .where(eq(tema.id, temaId))
      .limit(1);
    if (prog === undefined) {
      throw new NotFoundException(`tema ${String(temaId)} no encontrado`);
    }
    return prog.programa;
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
