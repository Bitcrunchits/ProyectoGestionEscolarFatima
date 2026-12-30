import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { ROLES } from '@fatima/shared';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  alumno,
  area,
  asignacionDocente,
  asistencia,
  auditLog,
  bloqueContenido,
  clase,
  claseTema,
  cicloFormativo,
  cicloLectivo,
  comision,
  curso,
  division,
  estadoAsistencia,
  legajo,
  materia,
  matricula,
  programaAnual,
  programaBloque,
  tema,
  turno,
  unidad,
} from '../../db/schema';
import type { ActualizarClase, CrearClase, RegistrarAsistencia } from './curso.dto';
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
   * S3 (DER §3): la clase se vincula al programa — bloque habilitado y unidad
   * obligatorios, validados contra el programa anual de la materia+año de la
   * comisión (ADR 0011); los temas quedan como clase_tema origen 'programa'.
   */
  async crearClase(
    usuarioId: number,
    comisionId: number,
    data: CrearClase,
  ): Promise<RegistroClase> {
    const com = await this.comisionO404(comisionId);
    if (!(await this.docenteDeComision(this.db, usuarioId, comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    const ctx = await this.contextoComision(comisionId);
    await this.validarVinculoPrograma(ctx, data.programaBloqueId, data.unidadId, data.temaIds);
    const temas = [...new Set(data.temaIds ?? [])];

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
            programaBloqueId: data.programaBloqueId,
            unidadId: data.unidadId,
            actividadRealizada: data.actividadRealizada ?? null,
            observaciones: data.observaciones ?? null,
            firma: data.firma ?? false,
            firmaFecha: data.firma === true ? new Date() : null,
            docenteId: usuarioId,
          })
          .returning();
        // returning() de un INSERT simple siempre trae una fila.
        const fila = nueva as typeof clase.$inferSelect;
        if (temas.length > 0) {
          await this.db
            .insert(claseTema)
            .values(temas.map((temaId) => ({ claseId: fila.id, temaId, origen: 'programa' })));
        }
        const temasCreados = await this.temasDeClases([fila.id]);
        return this.aRegistroClase(
          fila,
          await this.vinculoDeClase(fila.id),
          temasCreados.get(fila.id) ?? [],
        );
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
   * S3 (DER §3: «la selección se puede completar más tarde»): completa o
   * corrige una clase existente (borrador). Solo el docente con asignación
   * vigente sobre la comisión de la clase (403 para el resto, sin bypass).
   * temaIds presente reemplaza las etiquetas clase_tema por completo
   * (origen 'programa'); bloque/unidad se revalidan contra el programa de la
   * comisión si alguno de los tres cambia.
   */
  async actualizarClase(
    usuario: UsuarioAutenticado,
    claseId: number,
    data: ActualizarClase,
  ): Promise<RegistroClase> {
    const [cl] = await this.db.select().from(clase).where(eq(clase.id, claseId)).limit(1);
    if (cl === undefined) {
      throw new NotFoundException(`clase ${String(claseId)} no encontrada`);
    }
    if (!(await this.docenteDeComision(this.db, usuario.id, cl.comisionId))) {
      throw new ForbiddenException('No dictás esta comisión');
    }

    const bloqueId = data.programaBloqueId ?? cl.programaBloqueId;
    const unidadId = data.unidadId ?? cl.unidadId;

    if (
      data.programaBloqueId !== undefined ||
      data.unidadId !== undefined ||
      data.temaIds !== undefined
    ) {
      if (bloqueId === null || unidadId === null) {
        // clase_unidad_requiere_bloque_check: la unidad exige bloque.
        throw new BadRequestException(
          'la clase exige bloque y unidad: falta programaBloqueId o unidadId',
        );
      }
      const ctx = await this.contextoComision(cl.comisionId);
      await this.validarVinculoPrograma(ctx, bloqueId, unidadId, data.temaIds);
    }

    const ahora = new Date();
    const cambios: Partial<typeof clase.$inferInsert> = { updatedAt: ahora };
    if (data.programaBloqueId !== undefined) cambios.programaBloqueId = bloqueId;
    if (data.unidadId !== undefined) cambios.unidadId = unidadId;
    if (data.duracionEfectiva !== undefined) {
      cambios.duracionEfectiva = data.duracionEfectiva ?? null;
    }
    if (data.actividadRealizada !== undefined) cambios.actividadRealizada = data.actividadRealizada;
    if (data.observaciones !== undefined) cambios.observaciones = data.observaciones ?? null;
    if (data.firma !== undefined) {
      cambios.firma = data.firma;
      if (data.firma && !cl.firma) cambios.firmaFecha = ahora;
    }

    const [actualizada] = await this.db
      .update(clase)
      .set(cambios)
      .where(eq(clase.id, claseId))
      .returning();

    if (data.temaIds !== undefined) {
      const temas = [...new Set(data.temaIds)];
      await this.db.delete(claseTema).where(eq(claseTema.claseId, claseId));
      if (temas.length > 0) {
        await this.db
          .insert(claseTema)
          .values(temas.map((temaId) => ({ claseId, temaId, origen: 'programa' })));
      }
    }

    const temasActualizados = await this.temasDeClases([claseId]);
    return this.aRegistroClase(
      actualizada as typeof clase.$inferSelect,
      await this.vinculoDeClase(claseId),
      temasActualizados.get(claseId) ?? [],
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
        programaBloqueId: clase.programaBloqueId,
        unidadId: clase.unidadId,
        bloqueCodigo: bloqueContenido.codigo,
        bloqueNombre: bloqueContenido.nombre,
        unidadNombre: unidad.nombre,
        actividadRealizada: clase.actividadRealizada,
        observaciones: clase.observaciones,
        firma: clase.firma,
        firmaFecha: clase.firmaFecha,
        docenteId: clase.docenteId,
      })
      .from(clase)
      .leftJoin(programaBloque, eq(clase.programaBloqueId, programaBloque.id))
      .leftJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .leftJoin(unidad, eq(clase.unidadId, unidad.id))
      .where(eq(clase.comisionId, comisionId))
      .orderBy(desc(clase.fecha), desc(clase.numero), desc(clase.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [conteo] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(clase)
      .where(eq(clase.comisionId, comisionId));

    // Etiquetas de temas del lote en una sola query (columna Temas del libro).
    const temasPorClase = await this.temasDeClases(filas.map((f) => f.id));

    const data = filas.map((f) => ({
      id: f.id,
      comisionId: f.comisionId,
      divisionId: f.divisionId,
      numero: f.numero,
      fecha: f.fecha,
      duracionEfectiva: f.duracionEfectiva,
      programaBloqueId: f.programaBloqueId,
      unidadId: f.unidadId,
      bloque:
        f.programaBloqueId === null
          ? null
          : { id: f.programaBloqueId, codigo: f.bloqueCodigo ?? '', nombre: f.bloqueNombre ?? '' },
      unidad: f.unidadId === null ? null : { id: f.unidadId, nombre: f.unidadNombre ?? '' },
      temas: temasPorClase.get(f.id) ?? [],
      actividadRealizada: f.actividadRealizada,
      observaciones: f.observaciones,
      firma: f.firma,
      firmaFecha: f.firmaFecha,
      docenteId: f.docenteId,
    }));
    return { data, total: conteo?.total ?? 0 };
  }

  /**
   * S4 (DER §3/§5; S3/S4 de config-materias-ajustes): catálogo de programa
   * de la comisión para los selects dependientes del libro de aula —
   * programa anual de su materia+DIVISIÓN+ciclo con los bloques habilitados
   * (código+nombre+cuatrimestre), unidades y temas. Docente de la comisión
   * o Preceptoría (ADR 0008). Sin programa cargado responde
   * { programa: null, bloques: [], importables: […] }: divisiones hermanas
   * del mismo materia+año+ciclo que YA tienen programa (las propias
   * asignaciones del docente; Preceptoría/Admin ven todas), para que la web
   * ofrezca «Importar programa de 1.1». Con programa → importables: [].
   */
  async programaDeComision(
    usuario: UsuarioAutenticado,
    comisionId: number,
  ): Promise<ProgramaComision> {
    await this.comisionO404(comisionId);
    await this.exigirLecturaComision(usuario, comisionId);

    const ctx = await this.contextoComision(comisionId);
    const [prog] = await this.db
      .select({ id: programaAnual.id })
      .from(programaAnual)
      .where(
        and(
          eq(programaAnual.materiaId, ctx.materiaId),
          eq(programaAnual.divisionId, ctx.divisionId),
          eq(programaAnual.cicloLectivoId, ctx.cicloLectivoId),
        ),
      )
      .limit(1);
    if (prog === undefined) {
      return { programa: null, bloques: [], importables: await this.importables(usuario, ctx) };
    }

    const pbs = await this.db
      .select({
        id: programaBloque.id,
        codigo: bloqueContenido.codigo,
        nombre: bloqueContenido.nombre,
        cuatrimestre: bloqueContenido.cuatrimestre,
      })
      .from(programaBloque)
      .innerJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .where(eq(programaBloque.programaAnualId, prog.id))
      .orderBy(asc(programaBloque.orden), asc(programaBloque.id));
    if (pbs.length === 0) {
      return { programa: { id: prog.id }, bloques: [], importables: [] };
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

    return {
      programa: { id: prog.id },
      bloques: pbs.map((p) => ({
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        cuatrimestre: p.cuatrimestre,
        unidades: unidadesFilas
          .filter((u) => u.programaBloqueId === p.id)
          .map((u) => ({
            id: u.id,
            nombre: u.nombre,
            letraJerarquia: u.letraJerarquia,
            temas: (temasPorUnidad.get(u.id) ?? []).map((t) => ({
              id: t.id,
              nombre: t.nombre,
              numeroJerarquia: t.numeroJerarquia,
            })),
          })),
      })),
      importables: [],
    };
  }

  /**
   * S4 (config-materias-ajustes): divisiones hermanas del mismo
   * materia+año+ciclo que ya tienen programa anual — comisiones cuya
   * división comparte curso y ciclo lectivo con el contexto dado, distinta
   * división, con programa cargado. El DOCENTE ve solo las suyas (asignación
   * vigente de esa materia/curso); Preceptoría/Admin ven todas (la lectura
   * ya la autorizó exigirLecturaComision, aunque solo docente/ADMIN pueden
   * importar). Comision_materia_division_uq garantiza una fila por división.
   */
  private async importables(
    usuario: UsuarioAutenticado,
    ctx: { materiaId: number; divisionId: number; cursoId: number; cicloLectivoId: number },
  ): Promise<ImportablePrograma[]> {
    const hoy = hoyISO();
    const base = this.db
      .select({
        comisionId: comision.id,
        divisionId: division.id,
        divisionNombre: division.nombre,
        cursoNumero: curso.numero,
        programaId: programaAnual.id,
      })
      .from(comision)
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(cicloFormativo.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .innerJoin(
        programaAnual,
        and(
          eq(programaAnual.materiaId, comision.materiaId),
          eq(programaAnual.divisionId, division.id),
          eq(programaAnual.cicloLectivoId, cicloLectivo.id),
        ),
      );
    // El DOCENTE ve solo las comisiones con SU asignación vigente;
    // Preceptoría/Admin ven todas las hermanas con programa.
    const conAsignacionPropia =
      usuario.rol === ROLES.DOCENTE
        ? base.innerJoin(
            asignacionDocente,
            and(
              eq(asignacionDocente.comisionId, comision.id),
              eq(asignacionDocente.usuarioId, usuario.id),
              lte(asignacionDocente.vigenciaDesde, hoy),
              or(
                isNull(asignacionDocente.vigenciaHasta),
                gte(asignacionDocente.vigenciaHasta, hoy),
              ),
            ),
          )
        : base;
    return conAsignacionPropia
      .where(
        and(
          eq(comision.materiaId, ctx.materiaId),
          eq(division.cursoId, ctx.cursoId),
          eq(cicloLectivo.id, ctx.cicloLectivoId),
          ne(division.id, ctx.divisionId),
        ),
      )
      .orderBy(asc(division.nombre));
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

    const vinculo = await this.vinculoDeClase(claseId);
    const temasPorClase = await this.temasDeClases([claseId]);

    return {
      clase: this.aRegistroClase(cl, vinculo, temasPorClase.get(claseId) ?? []),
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

  /** Comisión existente o 404 problem+json.
   * Público: el módulo saberes lo reutiliza (S5, T2). */
  async comisionO404(comisionId: number): Promise<typeof comision.$inferSelect> {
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

  /** ¿Tiene el usuario una asignación docente VIGENTE sobre la comisión?
   * Público: el módulo saberes lo reutiliza para el seguimiento (S5, T2). */
  async docenteDeComision(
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
   * Público: el módulo saberes lo reutiliza (S3/S4, T2).
   */
  async exigirLecturaComision(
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

  /**
   * Contexto de la comisión para el programa anual (S3 de
   * config-materias-ajustes): materia + DIVISIÓN + curso del año de
   * cursado + ciclo lectivo del turno de la división. El programa se
   * resuelve por (materia, división, ciclo); cursoId queda para derivar
   * curso_id al crear/importar. Público: los módulos saberes, registros,
   * cierres y programa lo reutilizan.
   */
  async contextoComision(
    comisionId: number,
  ): Promise<{
    materiaId: number;
    divisionId: number;
    cursoId: number;
    cicloLectivoId: number;
  }> {
    const [ctx] = await this.db
      .select({
        materiaId: comision.materiaId,
        divisionId: division.id,
        cursoId: curso.id,
        cicloLectivoId: cicloLectivo.id,
      })
      .from(comision)
      .innerJoin(division, eq(comision.divisionId, division.id))
      .innerJoin(curso, eq(division.cursoId, curso.id))
      .innerJoin(cicloFormativo, eq(curso.cicloFormativoId, cicloFormativo.id))
      .innerJoin(turno, eq(cicloFormativo.turnoId, turno.id))
      .innerJoin(cicloLectivo, eq(turno.cicloLectivoId, cicloLectivo.id))
      .where(eq(comision.id, comisionId))
      .limit(1);
    if (ctx === undefined) {
      throw new NotFoundException(`comisión ${String(comisionId)} no encontrada`);
    }
    return ctx;
  }

  /**
   * S3 de config-materias-ajustes: validación del vínculo clase↔programa
   * antes de escribir.
   * - programa_bloque habilitado en el programa anual de la
   *   materia+DIVISIÓN de la comisión (inv. 8 base) → 422 'el bloque no
   *   pertenece al programa de la comisión';
   * - unidad pertenece a ese programa_bloque → 400 amigable;
   * - cada tema pertenece a la unidad declarada → 422 listando ofensores.
   */
  private async validarVinculoPrograma(
    ctx: { materiaId: number; divisionId: number; cursoId: number; cicloLectivoId: number },
    programaBloqueId: number,
    unidadId: number,
    temaIds: number[] | undefined,
  ): Promise<void> {
    const [habilitado] = await this.db
      .select({ id: programaBloque.id })
      .from(programaBloque)
      .innerJoin(programaAnual, eq(programaBloque.programaAnualId, programaAnual.id))
      .where(
        and(
          eq(programaBloque.id, programaBloqueId),
          eq(programaAnual.materiaId, ctx.materiaId),
          eq(programaAnual.divisionId, ctx.divisionId),
          eq(programaAnual.cicloLectivoId, ctx.cicloLectivoId),
        ),
      )
      .limit(1);
    if (habilitado === undefined) {
      throw new UnprocessableEntityException('el bloque no pertenece al programa de la comisión');
    }

    const [un] = await this.db
      .select({ id: unidad.id })
      .from(unidad)
      .where(and(eq(unidad.id, unidadId), eq(unidad.programaBloqueId, programaBloqueId)))
      .limit(1);
    if (un === undefined) {
      throw new BadRequestException('la unidad no pertenece al bloque declarado');
    }

    const temas = [...new Set(temaIds ?? [])];
    if (temas.length === 0) {
      return;
    }
    const validos = await this.db
      .select({ id: tema.id })
      .from(tema)
      .where(and(inArray(tema.id, temas), eq(tema.unidadId, unidadId)));
    const validosIds = new Set(validos.map((t) => t.id));
    const fuera = temas.filter((t) => !validosIds.has(t));
    if (fuera.length > 0) {
      throw new UnprocessableEntityException(
        `temas que no pertenecen a la unidad declarada: ${fuera.join(', ')}`,
      );
    }
  }

  /** Vínculo de programa de una clase: bloque (código+nombre) y unidad. */
  private async vinculoDeClase(claseId: number): Promise<VinculoClase> {
    const [v] = await this.db
      .select({
        programaBloqueId: clase.programaBloqueId,
        unidadId: clase.unidadId,
        bloqueCodigo: bloqueContenido.codigo,
        bloqueNombre: bloqueContenido.nombre,
        unidadNombre: unidad.nombre,
      })
      .from(clase)
      .leftJoin(programaBloque, eq(clase.programaBloqueId, programaBloque.id))
      .leftJoin(bloqueContenido, eq(programaBloque.bloqueContenidoId, bloqueContenido.id))
      .leftJoin(unidad, eq(clase.unidadId, unidad.id))
      .where(eq(clase.id, claseId))
      .limit(1);
    if (v === undefined) {
      return { programaBloqueId: null, unidadId: null, bloque: null, unidad: null };
    }
    return {
      programaBloqueId: v.programaBloqueId,
      unidadId: v.unidadId,
      bloque:
        v.programaBloqueId === null
          ? null
          : { id: v.programaBloqueId, codigo: v.bloqueCodigo ?? '', nombre: v.bloqueNombre ?? '' },
      unidad: v.unidadId === null ? null : { id: v.unidadId, nombre: v.unidadNombre ?? '' },
    };
  }

  private aRegistroClase(
    cl: typeof clase.$inferSelect,
    vinculo: VinculoClase,
    temas: Array<{ id: number; nombre: string; origen: string }> = [],
  ): RegistroClase {
    return {
      id: cl.id,
      comisionId: cl.comisionId,
      divisionId: cl.divisionId,
      numero: cl.numero,
      fecha: cl.fecha,
      duracionEfectiva: cl.duracionEfectiva,
      programaBloqueId: vinculo.programaBloqueId,
      unidadId: vinculo.unidadId,
      bloque: vinculo.bloque,
      unidad: vinculo.unidad,
      temas,
      actividadRealizada: cl.actividadRealizada,
      observaciones: cl.observaciones,
      firma: cl.firma,
      firmaFecha: cl.firmaFecha,
      docenteId: cl.docenteId,
    };
  }

  /**
   * Etiquetas clase_tema de un lote de clases en UNA query (evita N+1).
   * Devuelve por claseId los temas con su origen ('programa'/'cursada').
   */
  private async temasDeClases(claseIds: number[]): Promise<Map<number, Array<{
    id: number;
    nombre: string;
    origen: string;
  }>>> {
    const porClase = new Map<number, Array<{ id: number; nombre: string; origen: string }>>();
    if (claseIds.length === 0) {
      return porClase;
    }
    const filas = await this.db
      .select({
        claseId: claseTema.claseId,
        temaId: tema.id,
        nombre: tema.nombre,
        origen: claseTema.origen,
      })
      .from(claseTema)
      .innerJoin(tema, eq(claseTema.temaId, tema.id))
      .where(inArray(claseTema.claseId, claseIds))
      .orderBy(asc(claseTema.claseId), asc(tema.nombre));
    for (const f of filas) {
      const lista = porClase.get(f.claseId) ?? [];
      lista.push({ id: f.temaId, nombre: f.nombre, origen: f.origen });
      porClase.set(f.claseId, lista);
    }
    return porClase;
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
  programaBloqueId: number | null;
  unidadId: number | null;
  bloque: { id: number; codigo: string; nombre: string } | null;
  unidad: { id: number; nombre: string } | null;
  /** Etiquetas de temas de la clase (DER §3, columna Temas del libro). */
  temas: Array<{ id: number; nombre: string; origen: string }>;
  actividadRealizada: string | null;
  observaciones: string | null;
  firma: boolean;
  firmaFecha: Date | null;
  docenteId: number;
};

/** Vínculo de programa de la clase (S3/S4): bloque y unidad declarados. */
export interface VinculoClase {
  programaBloqueId: number | null;
  unidadId: number | null;
  bloque: { id: number; codigo: string; nombre: string } | null;
  unidad: { id: number; nombre: string } | null;
}

/**
 * S4: catálogo de programa por comisión — selects dependientes del libro de
 * aula. bloques[].id es programa_bloque.id (lo que la clase declara).
 * importables (S4 de config-materias-ajustes): divisiones hermanas con
 * programa cuando la comisión no tiene el suyo (vacío en el resto).
 */
export interface ProgramaComision {
  programa: { id: number } | null;
  bloques: Array<{
    id: number;
    codigo: string;
    nombre: string;
    cuatrimestre: number;
    unidades: Array<{
      id: number;
      nombre: string;
      letraJerarquia: string | null;
      temas: Array<{ id: number; nombre: string; numeroJerarquia: number | null }>;
    }>;
  }>;
  importables: ImportablePrograma[];
}

/** Comisión de una división hermana (mismo materia+año+ciclo) con programa
 * anual cargado, fuente de la importación (S4 de config-materias-ajustes). */
export interface ImportablePrograma {
  comisionId: number;
  divisionId: number;
  divisionNombre: string;
  cursoNumero: number;
  programaId: number;
}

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
