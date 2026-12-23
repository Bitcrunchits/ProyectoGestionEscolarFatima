import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, ilike, isNull, lte, or, sql } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import { alumno, auditLog, division, legajo, matricula } from '../../db/schema';
import { BadRequestConCampos } from '../../common/validation';
import { hoyISO } from '../../common/fechas';
import { traducirErrorPg } from '../../common/db-errors';
import type { CrearAlumno } from './legajo.dto';

/** INSTITUCION fila única: id fijo 1 (ADR 0005). */
const INSTITUCION_ID = 1;

export interface RegistroNomina {
  id: number;
  legajoId: number;
  divisionId: number;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
  alumno: { id: number; nombre: string; apellido: string };
}

interface FilaAlumnoCreado {
  alumno: typeof alumno.$inferSelect;
  legajo: typeof legajo.$inferSelect;
  matricula: typeof matricula.$inferSelect;
}

/**
 * S2: alta de alumnos con legajo y matrícula (ADR 0010), nómina de división
 * con búsqueda (DER §1) y auditoría del alta (ADR 0016).
 */
@Injectable()
export class LegajoService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * POST /alumnos: crea alumno + legajo + matrícula en UNA transacción
   * (DER §1: el legajo nace con la primera matriculación, uno por
   * alumno+institución). El número de legajo se deriva del id del alumno
   * (único por construcción, sin carrera de numeración); el esquema
   * institucional definitivo queda pendiente de la institución.
   * Registra audit_log 'alta_alumno' con autor del JWT y detalle sin datos
   * sensibles (el DNI del DTO no se persiste ni se audita: no hay columna).
   */
  async crearAlumno(autorId: number, data: CrearAlumno): Promise<FilaAlumnoCreado> {
    try {
      return await this.db.transaction(async (tx) => {
        const [div] = await tx
          .select({ id: division.id })
          .from(division)
          .where(eq(division.id, data.divisionId))
          .limit(1);
        if (div === undefined) {
          throw new BadRequestConCampos([
            { path: ['divisionId'], message: `no existe la división ${String(data.divisionId)}` },
          ]);
        }

        const [nuevoAlumno] = await tx
          .insert(alumno)
          .values({ nombre: data.nombre, apellido: data.apellido })
          .returning();
        const alumnoRow = nuevoAlumno as FilaAlumnoCreado['alumno'];

        const [nuevoLegajo] = await tx
          .insert(legajo)
          .values({
            alumnoId: alumnoRow.id,
            institucionId: INSTITUCION_ID,
            numero: `A${String(alumnoRow.id).padStart(6, '0')}`,
          })
          .returning();
        const legajoRow = nuevoLegajo as FilaAlumnoCreado['legajo'];

        const vigenciaDesde = data.vigenciaDesde ?? hoyISO();
        const [nuevaMatricula] = await tx
          .insert(matricula)
          .values({
            legajoId: legajoRow.id,
            divisionId: data.divisionId,
            vigenciaDesde,
          })
          .returning();
        const matriculaRow = nuevaMatricula as FilaAlumnoCreado['matricula'];

        await tx.insert(auditLog).values({
          autorId,
          accion: 'alta_alumno',
          recurso: 'alumno',
          recursoId: String(alumnoRow.id),
          detalle: {
            nombre: data.nombre,
            apellido: data.apellido,
            divisionId: data.divisionId,
            legajoId: legajoRow.id,
            matriculaId: matriculaRow.id,
            vigenciaDesde,
          },
        });

        return { alumno: alumnoRow, legajo: legajoRow, matricula: matriculaRow };
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * GET /divisiones/:id/nomina: matrículas vigentes a HOY de la división
   * (DER §1), unidas al alumno, con búsqueda ?q= por nombre o apellido
   * (contiene, case-insensitive). Paginada offset (S5), orden por id.
   */
  async nomina(
    divisionId: number,
    page: number,
    pageSize: number,
    q?: string,
  ): Promise<{ data: Array<RegistroNomina>; total: number }> {
    const hoy = hoyISO();
    const vigente = and(
      eq(matricula.divisionId, divisionId),
      lte(matricula.vigenciaDesde, hoy),
      or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, hoy)),
      q !== undefined
        ? or(ilike(alumno.nombre, `%${q}%`), ilike(alumno.apellido, `%${q}%`))
        : undefined,
    );

    const filas = await this.db
      .select({
        id: matricula.id,
        legajoId: matricula.legajoId,
        divisionId: matricula.divisionId,
        vigenciaDesde: matricula.vigenciaDesde,
        vigenciaHasta: matricula.vigenciaHasta,
        alumnoId: alumno.id,
        alumnoNombre: alumno.nombre,
        alumnoApellido: alumno.apellido,
      })
      .from(matricula)
      .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
      .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
      .where(vigente)
      .orderBy(asc(matricula.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(matricula)
      .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
      .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
      .where(vigente);

    return {
      data: filas.map((f) => ({
        id: f.id,
        legajoId: f.legajoId,
        divisionId: f.divisionId,
        vigenciaDesde: f.vigenciaDesde,
        vigenciaHasta: f.vigenciaHasta,
        alumno: { id: f.alumnoId, nombre: f.alumnoNombre, apellido: f.alumnoApellido },
      })),
      total: conteo?.total ?? 0,
    };
  }
}
