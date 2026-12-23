import { Inject, Injectable } from '@nestjs/common';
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
} from '../../db/schema';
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
   * vigenciaDesde de una asignación nueva: hoy por defecto (S1/DER §2; la
   * asignación debe estar vigente para que aparezca en «Mis materias»).
   */
  vigenciaPorDefecto(vigenciaDesde?: string): string {
    return vigenciaDesde ?? hoyISO();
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
