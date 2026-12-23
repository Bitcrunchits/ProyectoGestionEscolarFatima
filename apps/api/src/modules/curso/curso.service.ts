import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { ROLES } from '@fatima/shared';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  alumno,
  area,
  asignacionDocente,
  asistencia,
  auditLog,
  clase,
  cicloFormativo,
  cicloLectivo,
  comision,
  curso,
  division,
  estadoAsistencia,
  legajo,
  materia,
  matricula,
  turno,
} from '../../db/schema';
import type { CrearClase, RegistrarAsistencia } from './curso.dto';
import { hoyISO } from '../../common/fechas';
import { buscarErrorPg, traducirErrorPg } from '../../common/db-errors';
import type { UsuarioAutenticado } from '../auth/auth.constants';

/** Tipo del cliente dentro de una transacción Drizzle (mismos builders). */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Cliente = Database | Tx;

/**
 * S3/S4: «Mis materias», clases del libro de aula y toma de asistencia
 * (DER §2-§3). El docente solo ve lo suyo: el filtro es por usuario del JWT
 * y el acceso a una comisión exige asignación_docente vigente; no hay bypass
 * de rol. Preceptoría lee clases y detalle (ADR 0008: consulta habilitada).
 */
@Injectable()
export class CursoService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * S3: comisiones del docente autenticado vía asignacion_docente vigente,
   * unidas a materia + área + división + curso + ciclo lectivo. Filtrado por
   * el id del JWT: sin asignación vigente la lista es vacía (otro docente no
   * ve nada, sin importar su rol).
   */
  async materiasDelDocente(
    usuarioId: number,
    page: number,
    pageSize: number,
  ): Promise<{ data: Array<RegistroMateria>; total: number }> {
    const hoy = hoyISO();
    const asignada = and(
      eq(asignacionDocente.usuarioId, usuarioId),
      lte(asignacionDocente.vigenciaDesde, hoy),
      or(isNull(asignacionDocente.vigenciaHasta), gte(asignacionDocente.vigenciaHasta, hoy)),
    );

    const filas = await this.db
      .select({
        comisionId: comision.id,
        materiaId: materia.id,
        materiaNombre: materia.nombre,
        areaId: area.id,
        areaNombre: area.nombre,
        divisionId: division.id,
        divisionNombre: division.nombre,
        cursoId: curso.id,
        cursoNumero: curso.numero,
        cicloLectivoId: cicloLectivo.id,
        cicloLectivoAnio: cicloLectivo.anio,
      })
      .from(asignacionDocente)
      .innerJoin(comision, eq(asignacionDocente.comisionId, comision.id))
      .innerJoin(materia, eq(comision.materiaId, materia.id))
      .innerJoin(area, eq(materia.areaId, area.id))
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(cicloFormativo.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .where(asignada)
      .orderBy(asc(comision.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(asignacionDocente)
      .where(asignada);

    return {
      data: filas.map((f) => ({
        id: f.comisionId,
        materia: { id: f.materiaId, nombre: f.materiaNombre },
        area: { id: f.areaId, nombre: f.areaNombre },
        division: { id: f.divisionId, nombre: f.divisionNombre },
        curso: { id: f.cursoId, numero: f.cursoNumero },
        cicloLectivo: { id: f.cicloLectivoId, anio: f.cicloLectivoAnio },
      })),
      total: conteo?.total ?? 0,
    };
  }

  /**
   * S4: crea una clase de la comisión. Solo el docente con asignación vigente
   * (403 'No dictás esta comisión' en caso contrario, sin bypass de rol).
   * divisionId se replica desde la comisión (inv. 7: las FKs compuestas de
   * asistencia lo exigen); el número lo propone el servicio (máx + 1) y ante
   * una carrera de numeración (clase_comision_numero_uq) reintenta UNA vez
   * con el siguiente número; si vuelve a chocar, 409.
   */
  async crearClase(
    usuarioId: number,
    comisionId: number,
    data: CrearClase,
  ): Promise<typeof clase.$inferSelect> {
    const com = await this.comisionO404(comisionId);
    if (!(await this.docenteDeComision(this.db, usuarioId, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    for (let intento = 0; intento < 2; intento++) {
      const numero = await this.siguienteNumero(comisionId);
      try {
        const [nueva] = await this.db
          .insert(clase)
          .values({
            comisionId,
            divisionId: com.divisionId,
            numero,
            fecha: data.fecha,
            duracionEfectiva: data.duracionEfectiva ?? null,
            actividadRealizada: data.actividadRealizada ?? null,
            observaciones: data.observaciones ?? null,
            firma: data.firma ?? false,
            firmaFecha: data.firma === true ? new Date() : null,
            docenteId: usuarioId,
          })
          .returning();
        return nueva as typeof clase.$inferSelect;
      } catch (error) {
        const pg = buscarErrorPg(error);
        if (pg?.code === '23505' && pg.constraint === 'clase_comision_numero_uq') {
          continue; // carrera de numeración: proponer el siguiente número
        }
        traducirErrorPg(error);
      }
    }
    throw new ConflictException(
      'Conflicto de numeración de clases de la comisión (clase_comision_numero_uq): reintente',
    );
  }

  /**
   * S4: libro de aula de la comisión, paginado, más reciente primero.
   * Lectura para el docente de la comisión o Preceptoría (ADR 0008).
   */
  async listarClases(
    usuario: UsuarioAutenticado,
    comisionId: number,
    page: number,
    pageSize: number,
  ): Promise<{ data: Array<RegistroClase>; total: number }> {
    await this.comisionO404(comisionId);
    await this.exigirLecturaComision(usuario, comisionId);

    const filas = await this.db
      .select({
        id: clase.id,
        comisionId: clase.comisionId,
        divisionId: clase.divisionId,
        numero: clase.numero,
        fecha: clase.fecha,
        duracionEfectiva: clase.duracionEfectiva,
        actividadRealizada: clase.actividadRealizada,
        observaciones: clase.observaciones,
        firma: clase.firma,
        firmaFecha: clase.firmaFecha,
        docenteId: clase.docenteId,
      })
      .from(clase)
      .where(eq(clase.comisionId, comisionId))
      .orderBy(desc(clase.fecha), desc(clase.numero), desc(clase.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(clase)
      .where(eq(clase.comisionId, comisionId));

    return { data: filas, total: conteo?.total ?? 0 };
  }

  /**
   * S4: toma de asistencia en batch (DER §3). Validaciones ANTES de escribir:
   * - clase existe (404) y quien llama dicta esa comisión (403);
   * - cada matrícula pertenece a la división de la comisión y está vigente a
   *   la fecha de la clase (inv. 7) → 422 listando las matrículas ofensivas;
   * - cada estadoId existe en estado_asistencia (ADR 0007) → 400 listándolas;
   * - sin matrículas duplicadas en el lote (inv. 2 quedaría ambiguo).
   * Inv. 2 (única matrícula+clase): la fila existente NO se duplica; si el
   * estado CAMBIA se corrige guardando autor/fecha/estado anterior (ADR 0008)
   * y se registra audit_log 'correccion_asistencia'. Todo en UNA transacción.
   */
  async registrarAsistencia(
    usuario: UsuarioAutenticado,
    claseId: number,
    data: RegistrarAsistencia,
  ): Promise<{ creados: number; actualizados: number }> {
    try {
      return await this.db.transaction(async (tx) => {
        const [cl] = await tx.select().from(clase).where(eq(clase.id, claseId)).limit(1);
        if (cl === undefined) {
          throw new NotFoundException(`clase ${String(claseId)} no encontrada`);
        }
        if (!(await this.docenteDeComision(tx, usuario.id, cl.comisionId))) {
          throw new ForbiddenException('No dictás esta comisión');
        }

        const ids = data.registros.map((r) => r.matriculaId);
        const duplicadas = ids.filter((id, i) => ids.indexOf(id) !== i);
        if (duplicadas.length > 0) {
          throw new BadRequestException(
            `Matrículas duplicadas en el lote: ${[...new Set(duplicadas)].join(', ')}`,
          );
        }

        const vigentes = await tx
          .select({ id: matricula.id })
          .from(matricula)
          .where(
            and(
              inArray(matricula.id, ids),
              eq(matricula.divisionId, cl.divisionId),
              lte(matricula.vigenciaDesde, cl.fecha),
              or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, cl.fecha)),
            ),
          );
        const vigentesIds = new Set(vigentes.map((v) => v.id));
        const fueraDeDivision = ids.filter((id) => !vigentesIds.has(id));
        if (fueraDeDivision.length > 0) {
          throw new UnprocessableEntityException(
            `Matrículas que no pertenecen a la división de la comisión o no vigentes a la fecha de la clase: ${fueraDeDivision.join(', ')}`,
          );
        }

        const estadoIds = [...new Set(data.registros.map((r) => r.estadoId))];
        const estadosExistentes = await tx
          .select({ id: estadoAsistencia.id })
          .from(estadoAsistencia)
          .where(inArray(estadoAsistencia.id, estadoIds));
        const estadosIdsValidos = new Set(estadosExistentes.map((e) => e.id));
        const estadosInvalidos = estadoIds.filter((id) => !estadosIdsValidos.has(id));
        if (estadosInvalidos.length > 0) {
          throw new BadRequestException(`Estados de asistencia inexistentes: ${estadosInvalidos.join(', ')}`);
        }

        // Filas ya registradas para (matrícula, clase) — inv. 2.
        const existentes = await tx
          .select()
          .from(asistencia)
          .where(and(eq(asistencia.claseId, claseId), inArray(asistencia.matriculaId, ids)));
        const existentePorMatricula = new Map(existentes.map((e) => [e.matriculaId, e]));

        const ahora = new Date();
        let creados = 0;
        let actualizados = 0;
        const corregidos: Array<{ matriculaId: number; desde: number; hasta: number }> = [];
        for (const registro of data.registros) {
          const previa = existentePorMatricula.get(registro.matriculaId);
          if (previa === undefined) {
            await tx.insert(asistencia).values({
              matriculaId: registro.matriculaId,
              claseId,
              divisionId: cl.divisionId,
              estadoId: registro.estadoId,
            });
            creados++;
          } else if (previa.estadoId !== registro.estadoId) {
            // Corrección (ADR 0008): autor, fecha y estado anterior quedan
            // guardados en la propia fila; el evento se audita aparte.
            await tx
              .update(asistencia)
              .set({
                estadoId: registro.estadoId,
                corregidoPorId: usuario.id,
                corregidoEn: ahora,
                estadoAnteriorId: previa.estadoId,
                updatedAt: ahora,
              })
              .where(eq(asistencia.id, previa.id));
            actualizados++;
            corregidos.push({
              matriculaId: registro.matriculaId,
              desde: previa.estadoId,
              hasta: registro.estadoId,
            });
          }
          // Estado idéntico al ya registrado: nada que hacer (idempotente).
        }

        if (corregidos.length > 0) {
          await tx.insert(auditLog).values({
            autorId: usuario.id,
            accion: 'correccion_asistencia',
            recurso: 'clase',
            recursoId: String(claseId),
            detalle: {
              claseId,
              matriculaIds: corregidos.map((c) => c.matriculaId),
              cambios: corregidos,
            },
          });
        }

        return { creados, actualizados };
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * S4: clase + comisión + toma de lista completa: una fila por matrícula
   * vigente a la fecha de la clase (los ausentes de registro incluidos, con
   * estado null), unida al alumno y al estado (ADR 0007). Docente de la
   * comisión o Preceptoría.
   */
  async detalleClase(
    usuario: UsuarioAutenticado,
    claseId: number,
  ): Promise<DetalleClase> {
    const [cl] = await this.db.select().from(clase).where(eq(clase.id, claseId)).limit(1);
    if (cl === undefined) {
      throw new NotFoundException(`clase ${String(claseId)} no encontrada`);
    }
    await this.exigirLecturaComision(usuario, cl.comisionId);

    const [com] = await this.db
      .select({
        id: comision.id,
        materiaId: materia.id,
        materiaNombre: materia.nombre,
        areaId: area.id,
        areaNombre: area.nombre,
        divisionId: division.id,
        divisionNombre: division.nombre,
        cursoId: curso.id,
        cursoNumero: curso.numero,
        cicloLectivoId: cicloLectivo.id,
        cicloLectivoAnio: cicloLectivo.anio,
      })
      .from(comision)
      .innerJoin(materia, eq(comision.materiaId, materia.id))
      .innerJoin(area, eq(materia.areaId, area.id))
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(cicloFormativo.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .where(eq(comision.id, cl.comisionId))
      .limit(1);

    const filas = await this.db
      .select({
        matriculaId: matricula.id,
        alumnoId: alumno.id,
        alumnoNombre: alumno.nombre,
        alumnoApellido: alumno.apellido,
        asistenciaId: asistencia.id,
        estadoId: estadoAsistencia.id,
        estadoCodigo: estadoAsistencia.codigo,
        estadoNombre: estadoAsistencia.nombre,
        corregidoPorId: asistencia.corregidoPorId,
        corregidoEn: asistencia.corregidoEn,
        estadoAnteriorId: asistencia.estadoAnteriorId,
      })
      .from(matricula)
      .innerJoin(legajo, eq(matricula.legajoId, legajo.id))
      .innerJoin(alumno, eq(legajo.alumnoId, alumno.id))
      .leftJoin(
        asistencia,
        sql`${asistencia.matriculaId} = ${matricula.id} and ${asistencia.claseId} = ${claseId}`,
      )
      .leftJoin(estadoAsistencia, eq(asistencia.estadoId, estadoAsistencia.id))
      .where(
        and(
          eq(matricula.divisionId, cl.divisionId),
          lte(matricula.vigenciaDesde, cl.fecha),
          or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, cl.fecha)),
        ),
      )
      .orderBy(asc(alumno.apellido), asc(alumno.nombre), asc(matricula.id));

    return {
      clase: {
        id: cl.id,
        comisionId: cl.comisionId,
        divisionId: cl.divisionId,
        numero: cl.numero,
        fecha: cl.fecha,
        duracionEfectiva: cl.duracionEfectiva,
        actividadRealizada: cl.actividadRealizada,
        observaciones: cl.observaciones,
        firma: cl.firma,
        firmaFecha: cl.firmaFecha,
        docenteId: cl.docenteId,
      },
      comision:
        com === undefined
          ? null
          : {
              id: com.id,
              materia: { id: com.materiaId, nombre: com.materiaNombre },
              area: { id: com.areaId, nombre: com.areaNombre },
              division: { id: com.divisionId, nombre: com.divisionNombre },
              curso: { id: com.cursoId, numero: com.cursoNumero },
              cicloLectivo: { id: com.cicloLectivoId, anio: com.cicloLectivoAnio },
            },
      asistencia: filas.map((f) => ({
        matriculaId: f.matriculaId,
        alumno: { id: f.alumnoId, nombre: f.alumnoNombre, apellido: f.alumnoApellido },
        estado:
          f.estadoId === null
            ? null
            : { id: f.estadoId, codigo: f.estadoCodigo ?? '', nombre: f.estadoNombre ?? '' },
        corregidoPorId: f.corregidoPorId,
        corregidoEn: f.corregidoEn,
        estadoAnteriorId: f.estadoAnteriorId,
      })),
    };
  }

  /** Comisión existente o 404 problem+json. */
  private async comisionO404(comisionId: number): Promise<typeof comision.$inferSelect> {
    const [com] = await this.db
      .select()
      .from(comision)
      .where(eq(comision.id, comisionId))
      .limit(1);
    if (com === undefined) {
      throw new NotFoundException(`comisión ${String(comisionId)} no encontrada`);
    }
    return com;
  }

  /** ¿Tiene el usuario una asignación docente VIGENTE sobre la comisión? */
  private async docenteDeComision(
    cliente: Cliente,
    usuarioId: number,
    comisionId: number,
  ): Promise<boolean> {
    const [asignacion] = await cliente
      .select({ id: asignacionDocente.id })
      .from(asignacionDocente)
      .where(
        and(
          eq(asignacionDocente.usuarioId, usuarioId),
          eq(asignacionDocente.comisionId, comisionId),
          lte(asignacionDocente.vigenciaDesde, hoyISO()),
          or(isNull(asignacionDocente.vigenciaHasta), gte(asignacionDocente.vigenciaHasta, hoyISO())),
        ),
      )
      .limit(1);
    return asignacion !== undefined;
  }

  /**
   * Lectura de una comisión/clase: Preceptoría consulta siempre (ADR 0008);
   * el resto necesita asignación vigente. Sin bypass de rol.
   */
  private async exigirLecturaComision(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<void> {
    if (usuario.rol === ROLES.PRECEPTORIA) {
      return;
    }
    if (await this.docenteDeComision(this.db, usuario.id, comisionId)) {
      return;
    }
    throw new ForbiddenException('No dictás esta comisión');
  }

  /** Número siguiente de la comisión: máx. existente + 1 (DER §3). */
  private async siguienteNumero(comisionId: number): Promise<number> {
    const [fila] = await this.db
      .select({ maximo: sql<number | null>`max(${clase.numero})` })
      .from(clase)
      .where(eq(clase.comisionId, comisionId));
    return (fila?.maximo ?? 0) + 1;
  }
}

export interface RegistroMateria {
  id: number;
  materia: { id: number; nombre: string };
  area: { id: number; nombre: string };
  division: { id: number; nombre: string };
  curso: { id: number; numero: number };
  cicloLectivo: { id: number; anio: number };
}

export type RegistroClase = {
  id: number;
  comisionId: number;
  divisionId: number;
  numero: number;
  fecha: string;
  duracionEfectiva: number | null;
  actividadRealizada: string | null;
  observaciones: string | null;
  firma: boolean;
  firmaFecha: Date | null;
  docenteId: number;
};

export interface DetalleClase {
  clase: RegistroClase;
  comision: RegistroMateria | null;
  asistencia: Array<{
    matriculaId: number;
    alumno: { id: number; nombre: string; apellido: string };
    estado: { id: number; codigo: string; nombre: string } | null;
    corregidoPorId: number | null;
    corregidoEn: Date | null;
    estadoAnteriorId: number | null;
  }>;
}
