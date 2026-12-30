import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  area,
  asignacionDocente,
  cicloFormativo,
  cicloLectivo,
  comision,
  curso,
  division,
  estadoAsistencia,
  materia,
  turno,
  usuario,
} from '../../db/schema';
import type { Rol } from '@fatima/shared';
import { CrudTabla } from '../../common/crud';
import { hoyISO } from '../../common/fechas';

/**
 * S1: datos maestros de estructura (ADR 0009/0010). Un CrudTabla por recurso
 * (misma base por la que andan las rutas): ciclo lectivo → turno → ciclo
 * formativo → curso → división; área → materia; comisión = materia+división;
 * asignación docente alimenta «Mis materias» (DER §2).
 */
@Injectable()
export class EstructuraService {
  readonly ciclosLectivos: CrudTabla<typeof cicloLectivo>;
  readonly turnos: CrudTabla<typeof turno>;
  readonly ciclosFormativos: CrudTabla<typeof cicloFormativo>;
  readonly cursos: CrudTabla<typeof curso>;
  readonly divisiones: CrudTabla<typeof division>;
  readonly areas: CrudTabla<typeof area>;
  readonly materias: CrudTabla<typeof materia>;
  readonly comisiones: CrudTabla<typeof comision>;
  readonly asignacionesDocente: CrudTabla<typeof asignacionDocente>;
  private readonly db: Database;

  constructor(@Inject(DB) db: Database) {
    this.db = db;
    this.ciclosLectivos = new CrudTabla(db, cicloLectivo, { nombreRecurso: 'ciclo lectivo' });
    this.turnos = new CrudTabla(db, turno, { nombreRecurso: 'turno' });
    this.ciclosFormativos = new CrudTabla(db, cicloFormativo, {
      nombreRecurso: 'ciclo formativo',
    });
    this.cursos = new CrudTabla(db, curso, { nombreRecurso: 'curso' });
    this.divisiones = new CrudTabla(db, division, { nombreRecurso: 'división' });
    this.areas = new CrudTabla(db, area, { nombreRecurso: 'área' });
    this.materias = new CrudTabla(db, materia, { nombreRecurso: 'materia' });
    this.comisiones = new CrudTabla(db, comision, { nombreRecurso: 'comisión' });
    this.asignacionesDocente = new CrudTabla(db, asignacionDocente, {
      nombreRecurso: 'asignación docente',
    });
  }

  /**
   * Vigencia de una asignación (DER §2). vigenciaDesde por defecto hoy para
   * que «Mis materias» la vea de inmediato.
   */
  vigenciaPorDefecto(vigenciaDesde?: string): string {
    return vigenciaDesde ?? hoyISO();
  }

  /**
   * S3 (preceptoria-y-edicion): usuarios activos por rol (para el select de
   * docentes de la pantalla de asignaciones). Campos mínimos, sin hash ni
   * flags de credenciales. rol opcional: sin filtro trae todos los activos.
   */
  async listarUsuarios(
    page: number,
    pageSize: number,
    rol?: Rol,
  ): Promise<{
    data: Array<{
      id: number;
      dni: string;
      nombre: string;
      apellido: string;
      rol: string;
      activo: boolean;
    }>;
    total: number;
  }> {
    const condiciones = [eq(usuario.activo, true)];
    if (rol !== undefined) {
      condiciones.push(eq(usuario.rol, rol));
    }
    const data = await this.db
      .select({
        id: usuario.id,
        dni: usuario.dni,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        rol: usuario.rol,
        activo: usuario.activo,
      })
      .from(usuario)
      .where(and(...condiciones))
      .orderBy(asc(usuario.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(usuario)
      .where(and(...condiciones));
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * Divisiones con su contexto legible (curso, ciclo formativo, turno y
   * ciclo lectivo) para los selects de la pantalla de asignaciones: una
   * división «1.1» no se puede distinguir sin su curso y su año.
   */
  async listarDivisiones(
    page: number,
    pageSize: number,
  ): Promise<{
    data: Array<{
      id: number;
      cursoId: number;
      turnoId: number;
      nombre: string;
      curso: { id: number; numero: number };
      cicloFormativo: { id: number; nombre: string };
      turno: { id: number; nombre: string };
      cicloLectivo: { id: number; anio: number };
    }>;
    total: number;
  }> {
    const data = await this.db
      .select({
        id: division.id,
        cursoId: division.cursoId,
        turnoId: division.turnoId,
        nombre: division.nombre,
        curso: { id: curso.id, numero: curso.numero },
        cicloFormativo: { id: cicloFormativo.id, nombre: cicloFormativo.nombre },
        turno: { id: turno.id, nombre: turno.nombre },
        cicloLectivo: { id: cicloLectivo.id, anio: cicloLectivo.anio },
      })
      .from(division)
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(division.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .orderBy(asc(cicloLectivo.anio), asc(curso.numero), asc(division.nombre))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(division);
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * S3 (preceptoria-y-edicion): comisiones con materia y división unidas
   * (nombre legible) para la pantalla de asignaciones de Preceptoría.
   */
  async listarComisiones(
    page: number,
    pageSize: number,
  ): Promise<{
    data: Array<{
      id: number;
      materiaId: number;
      divisionId: number;
      materia: { id: number; nombre: string };
      division: {
        id: number;
        nombre: string;
        curso: { id: number; numero: number };
        cicloFormativo: { id: number; nombre: string };
        cicloLectivo: { id: number; anio: number };
      };
    }>;
    total: number;
  }> {
    // Selección plana + armado en JS: drizzle no tipa objetos anidados de
    // más de un nivel en select().
    const filas = await this.db
      .select({
        id: comision.id,
        materiaId: comision.materiaId,
        divisionId: comision.divisionId,
        materiaNombre: materia.nombre,
        divisionNombre: division.nombre,
        cursoId: curso.id,
        cursoNumero: curso.numero,
        cicloFormativoId: cicloFormativo.id,
        cicloFormativoNombre: cicloFormativo.nombre,
        cicloLectivoId: cicloLectivo.id,
        cicloLectivoAnio: cicloLectivo.anio,
      })
      .from(comision)
      .innerJoin(materia, eq(comision.materiaId, materia.id))
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(division.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .orderBy(asc(cicloLectivo.anio), asc(curso.numero), asc(division.nombre), asc(comision.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const data = filas.map((f) => ({
      id: f.id,
      materiaId: f.materiaId,
      divisionId: f.divisionId,
      materia: { id: f.materiaId, nombre: f.materiaNombre },
      division: {
        id: f.divisionId,
        nombre: f.divisionNombre,
        curso: { id: f.cursoId, numero: f.cursoNumero },
        cicloFormativo: { id: f.cicloFormativoId, nombre: f.cicloFormativoNombre },
        cicloLectivo: { id: f.cicloLectivoId, anio: f.cicloLectivoAnio },
      },
    }));
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(comision);
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * S3 (preceptoria-y-edicion): asignaciones docentes, filtrable por
   * comisión (para mostrar el docente de cada comisión en la pantalla de
   * asignaciones).
   */
  async listarAsignacionesDocente(
    page: number,
    pageSize: number,
    comisionId?: number,
  ): Promise<{ data: Array<typeof asignacionDocente.$inferSelect>; total: number }> {
    const condiciones =
      comisionId === undefined ? [] : [eq(asignacionDocente.comisionId, comisionId)];
    const data = await this.db
      .select()
      .from(asignacionDocente)
      .where(condiciones.length > 0 ? and(...condiciones) : undefined)
      .orderBy(asc(asignacionDocente.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(asignacionDocente)
      .where(condiciones.length > 0 ? and(...condiciones) : undefined);
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * S8: ciclo lectivo activo (el 'abierto') — defaults de los formularios
   * de la web (Preceptoría y docente heredan el ciclo vigente). Datos
   * previos a la invariante pueden tener más de uno abierto: se devuelve el
   * de mayor año.
   */
  async cicloActivo(): Promise<typeof cicloLectivo.$inferSelect | null> {
    const [ciclo] = await this.db
      .select()
      .from(cicloLectivo)
      .where(eq(cicloLectivo.estado, 'abierto'))
      .orderBy(desc(cicloLectivo.anio))
      .limit(1);
    return ciclo ?? null;
  }

  /**
   * S8: alta de ciclo lectivo. Lo crea Secretaría; en el piloto lo hace el
   * ADMIN a su nombre (rol diferido, ADR 0009). Solo UN ciclo 'abierto' a
   * la vez: si ya hay uno abierto y el nuevo nace abierto (estado por
   * defecto de la tabla) → 409.
   */
  async crearCicloLectivo(
    data: { anio: number; estado?: 'abierto' | 'cerrado' },
  ): Promise<typeof cicloLectivo.$inferSelect> {
    const estado = data.estado ?? 'abierto';
    if (estado === 'abierto') {
      await this.exigirSinCicloAbierto();
    }
    return this.ciclosLectivos.crear({ anio: data.anio, estado });
  }

  /**
   * S8: edición de ciclo lectivo (ADMIN). Poner estado 'abierto' mientras
   * OTRO ciclo ya está abierto → 409 (solo un abierto a la vez).
   */
  async actualizarCicloLectivo(
    id: number,
    data: { anio?: number; estado?: 'abierto' | 'cerrado' },
  ): Promise<typeof cicloLectivo.$inferSelect> {
    if (data.estado === 'abierto') {
      await this.exigirSinCicloAbierto(id);
    }
    return this.ciclosLectivos.actualizar(id, data);
  }

  /** Invariante S8: a lo sumo un ciclo 'abierto' (excluyendo `exceptoId`). */
  private async exigirSinCicloAbierto(exceptoId?: number): Promise<void> {
    const condiciones = [eq(cicloLectivo.estado, 'abierto')];
    if (exceptoId !== undefined) {
      condiciones.push(ne(cicloLectivo.id, exceptoId));
    }
    const [abierto] = await this.db
      .select({ id: cicloLectivo.id })
      .from(cicloLectivo)
      .where(and(...condiciones))
      .limit(1);
    if (abierto !== undefined) {
      throw new ConflictException('ya existe un ciclo lectivo abierto');
    }
  }

  /**
   * Catálogo de estados de asistencia sembrado (ADR 0007), para la grilla de
   * toma de asistencia del frontend. Orden fijo por `orden`.
   */
  async estadosAsistencia() {
    return this.db
      .select({
        id: estadoAsistencia.id,
        codigo: estadoAsistencia.codigo,
        nombre: estadoAsistencia.nombre,
        cuentaComoFalta: estadoAsistencia.cuentaComoFalta,
        computoPendiente: estadoAsistencia.computoPendiente,
      })
      .from(estadoAsistencia)
      .orderBy(estadoAsistencia.orden);
  }
}
