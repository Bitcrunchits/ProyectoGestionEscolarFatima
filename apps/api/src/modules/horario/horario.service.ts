import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { ROLES } from '@fatima/shared';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import { asignacionHoraria, bloqueHorario } from '../../db/schema';
import { CrudTabla } from '../../common/crud';
import { traducirErrorPg } from '../../common/db-errors';
import { hoyISO } from '../../common/fechas';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';

/**
 * S3 (preceptoria-y-edicion): horarios institucionales. Bloque horario =
 * (división, día, hora de inicio, duración); la asignación horaria ancla una
 * comisión a un bloque de SU MISMA división (invariante 8: las FKs
 * compuestas de la migración 0000 lo fuerzan en la base; aquí se valida
 * antes para responder 422 con mensaje claro y no un 500 por FK).
 */
@Injectable()
export class HorarioService {
  readonly bloques: CrudTabla<typeof bloqueHorario>;
  private readonly db: Database;

  constructor(
    @Inject(DB) db: Database,
    private readonly curso: CursoService,
  ) {
    this.db = db;
    this.bloques = new CrudTabla(db, bloqueHorario, { nombreRecurso: 'bloque horario' });
  }

  /** Lista de bloques horarios, filtrable por división (S3). */
  async listarBloques(
    page: number,
    pageSize: number,
    divisionId?: number,
  ): Promise<{ data: Array<typeof bloqueHorario.$inferSelect>; total: number }> {
    const condiciones =
      divisionId === undefined ? [] : [eq(bloqueHorario.divisionId, divisionId)];
    const data = await this.db
      .select()
      .from(bloqueHorario)
      .where(condiciones.length > 0 ? and(...condiciones) : undefined)
      .orderBy(asc(bloqueHorario.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(bloqueHorario)
      .where(condiciones.length > 0 ? and(...condiciones) : undefined);
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * Horario de la comisión (S3): asignaciones vigentes con el bloque unido
   * (día, hora, duración). Lectura: Preceptoría/Admin o docente asignado.
   */
  async listarAsignacionesDeComision(usuario: UsuarioAutenticado, comisionId: number) {
    const com = await this.curso.comisionO404(comisionId);
    await this.exigirAccesoHorario(usuario, com.id);

    const filas = await this.db
      .select({
        id: asignacionHoraria.id,
        bloqueHorarioId: asignacionHoraria.bloqueHorarioId,
        comisionId: asignacionHoraria.comisionId,
        divisionId: asignacionHoraria.divisionId,
        vigenciaDesde: asignacionHoraria.vigenciaDesde,
        vigenciaHasta: asignacionHoraria.vigenciaHasta,
        diaSemana: bloqueHorario.diaSemana,
        horaInicio: bloqueHorario.horaInicio,
        duracionMinutos: bloqueHorario.duracionMinutos,
      })
      .from(asignacionHoraria)
      .innerJoin(bloqueHorario, eq(asignacionHoraria.bloqueHorarioId, bloqueHorario.id))
      .where(eq(asignacionHoraria.comisionId, comisionId))
      .orderBy(asc(asignacionHoraria.id));

    return filas.map((f) => ({
      id: f.id,
      bloqueHorarioId: f.bloqueHorarioId,
      comisionId: f.comisionId,
      divisionId: f.divisionId,
      vigenciaDesde: f.vigenciaDesde,
      vigenciaHasta: f.vigenciaHasta,
      bloque: {
        id: f.bloqueHorarioId,
        diaSemana: f.diaSemana,
        horaInicio: f.horaInicio,
        duracionMinutos: f.duracionMinutos,
      },
    }));
  }

  /**
   * S3: asigna la comisión a un bloque horario. Escritura: Preceptoría/Admin
   * o el docente asignado a la comisión (el docente también arma su horario).
   * El bloque debe ser de la MISMA división de la comisión: se valida antes
   * del insert (422 con mensaje claro; la FK compuesta ya lo exigiría).
   */
  async crearAsignacion(
    usuario: UsuarioAutenticado,
    comisionId: number,
    data: { bloqueHorarioId: number; vigenciaDesde?: string; vigenciaHasta?: string | null },
  ): Promise<typeof asignacionHoraria.$inferSelect> {
    const com = await this.curso.comisionO404(comisionId);
    await this.exigirAccesoHorario(usuario, com.id);

    const bloque = await this.bloqueO404(data.bloqueHorarioId);
    if (bloque.divisionId !== com.divisionId) {
      throw new UnprocessableEntityException(
        `el bloque horario ${String(bloque.id)} pertenece a la división ${String(bloque.divisionId)} y la comisión ${String(com.id)} es de la división ${String(com.divisionId)}: el horario debe coincidir con la división de la comisión`,
      );
    }

    try {
      const filas = await this.db
        .insert(asignacionHoraria)
        .values({
          bloqueHorarioId: bloque.id,
          comisionId: com.id,
          divisionId: com.divisionId,
          vigenciaDesde: data.vigenciaDesde ?? hoyISO(),
          vigenciaHasta: data.vigenciaHasta ?? null,
        })
        .returning();
      // returning() de un INSERT simple siempre trae una fila.
      return filas[0] as typeof asignacionHoraria.$inferSelect;
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /** Elimina una asignación horaria (mismos roles que la escritura; S3). */
  async eliminarAsignacion(usuario: UsuarioAutenticado, id: number): Promise<void> {
    const [asig] = await this.db
      .select()
      .from(asignacionHoraria)
      .where(eq(asignacionHoraria.id, id))
      .limit(1);
    if (asig === undefined) {
      throw new NotFoundException(`asignación horaria ${String(id)} no encontrada`);
    }
    await this.exigirAccesoHorario(usuario, asig.comisionId);
    try {
      const filas = await this.db
        .delete(asignacionHoraria)
        .where(eq(asignacionHoraria.id, id))
        .returning({ id: asignacionHoraria.id });
      if (filas.length === 0) {
        throw new NotFoundException(`asignación horaria ${String(id)} no encontrada`);
      }
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /** Bloque horario por id; 404 problem+json si no existe. */
  private async bloqueO404(id: number): Promise<typeof bloqueHorario.$inferSelect> {
    const [bloque] = await this.db
      .select()
      .from(bloqueHorario)
      .where(eq(bloqueHorario.id, id))
      .limit(1);
    if (bloque === undefined) {
      throw new NotFoundException(`bloque horario ${String(id)} no encontrado`);
    }
    return bloque;
  }

  /**
   * Acceso al horario de una comisión (S3): Preceptoría/Admin administran
   * los horarios; el docente con asignación vigente sobre la comisión puede
   * ver y armar el suyo. Sin bypass de rol.
   */
  private async exigirAccesoHorario(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<void> {
    if (usuario.rol === ROLES.ADMIN || usuario.rol === ROLES.PRECEPTORIA) {
      return;
    }
    if (await this.curso.docenteDeComision(this.db, usuario.id, comisionId)) {
      return;
    }
    throw new ForbiddenException('No dictás esta comisión');
  }
}
