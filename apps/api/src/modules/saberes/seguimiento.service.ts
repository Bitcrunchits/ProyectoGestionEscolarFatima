import {
  ForbiddenException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, eq, gte, isNull, lte, or } from 'drizzle-orm';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import {
  comisionSaber,
  evidenciaSaber,
  matricula,
  seguimientoSaber,
} from '../../db/schema';
import { traducirErrorPg } from '../../common/db-errors';
import { hoyISO } from '../../common/fechas';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from '../curso/curso.service';
import { SaberesService, agruparCatalogoPorTemas, type FilaCatalogoTema } from './saberes.service';
import type { EstadoSeguimiento, OrigenEvidencia, RegistrarSeguimiento } from './saberes.dto';

/** Tipo del cliente dentro de una transacción Drizzle (mismos builders). */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Cliente = Database | Tx;

/**
 * T2 (S5, DER §6): seguimiento por alumno sobre el catálogo de saberes de la
 * comisión. Cada registro crea el NUEVO estado vigente de (matrícula,
 * comision_saber) y deja el anterior como historial (vigente=false,
 * invariante 3: seguimiento_saber_vigente_uq índice único parcial WHERE
 * vigente=true), cada fila con su evidencia fechada propia. Solo el docente
 * de la comisión escribe (403 'No dictás esta comisión', sin bypass de rol).
 */
@Injectable()
export class SeguimientoService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly curso: CursoService,
    private readonly saberes: SaberesService,
  ) {}

  /**
   * S5 (DER §6): registra/actualiza el estado vigente del saber para la
   * matrícula. Validaciones ANTES de escribir (misma pauta que asistencia):
   * - quien llama dicta la comisión (403);
   * - matrícula vigente HOY en la división de la comisión (inv. 7) → 422
   *   nombrando a la ofensora;
   * - comisionSaberId ∈ catálogo de la comisión (auto-provisionado antes,
   *   idempotente) → 422;
   * - estado ∈ enum estado_seguimiento (zod, 400 en el controlador).
   * Efecto en UNA transacción: el vigente anterior pasa a historial
   * (vigente=false, conserva su evidencia), se inserta el nuevo vigente con
   * fecha de hoy y docente del JWT, y si vino evidencia se inserta su fila
   * (origen polimórfico tipo+id; origen_id/resultado ausentes se guardan
   * como 0/'' porque las columnas son NOT NULL) referenciada como última
   * evidencia del seguimiento.
   */
  async registrarSeguimiento(
    usuario: UsuarioAutenticado,
    comisionId: number,
    data: RegistrarSeguimiento,
  ): Promise<SeguimientoRegistrado> {
    try {
      return await this.db.transaction(async (tx) => {
        const com = await this.curso.comisionO404(comisionId);
        if (!(await this.curso.docenteDeComision(tx, usuario.id, comisionId))) {
          throw new ForbiddenException('No dictás esta comisión');
        }

        await this.exigirMatriculaVigente(tx, com.divisionId, data.matriculaId);

        // El catálogo de la comisión queda asegurado antes de validar la
        // pertenencia del comision_saber (provisión idempotente, T1).
        await this.saberes.asegurarComisionSaber(tx, comisionId);
        const [vinculo] = await tx
          .select({ id: comisionSaber.id })
          .from(comisionSaber)
          .where(
            and(eq(comisionSaber.id, data.comisionSaberId), eq(comisionSaber.comisionId, comisionId)),
          )
          .limit(1);
        if (vinculo === undefined) {
          throw new UnprocessableEntityException(
            `el comision_saber ${String(data.comisionSaberId)} no pertenece al catálogo de la comisión ${String(comisionId)}`,
          );
        }

        // Historial (invariante 3): el vigente anterior pasa a vigente=false
        // conservando su fila y su evidencia; el nuevo estado es una fila
        // nueva (rastro completo de transiciones).
        const { seguimiento: fila, evidenciaId } = await this.aplicarTransicion(
          tx,
          usuario.id,
          data.matriculaId,
          data.comisionSaberId,
          data.estado,
          data.evidencia,
        );

        return {
          id: fila.id,
          matriculaId: fila.matriculaId,
          comisionSaberId: fila.comisionSaberId,
          estado: fila.estado,
          fecha: fila.fecha,
          docenteId: fila.docenteId,
          vigente: true,
          evidenciaId,
        };
      });
    } catch (error) {
      traducirErrorPg(error);
    }
  }

  /**
   * Núcleo reutilizable de la transición del estado vigente de (matrícula,
   * comision_saber) — historial + fila nueva + evidencia opcional (DER §6,
   * invariante 3, seguimiento_saber_vigente_uq). Público: el módulo
   * registros lo reutiliza para que el guardado de una celda de la
   * planilla (nota + marcas de saberes) suceda TODO dentro de UNA
   * transacción (S3 de registros-matriz). Quien llama ya validó matrícula
   * y pertenencia del comision_saber; el cliente debe ser una transacción
   * Drizzle o la conexión raíz.
   */
  async aplicarTransicion(
    cliente: Cliente,
    docenteId: number,
    matriculaId: number,
    comisionSaberId: number,
    estado: EstadoSeguimiento,
    evidencia?: { origenTipo: OrigenEvidencia; origenId?: number; resultado?: string },
  ): Promise<{
    seguimiento: typeof seguimientoSaber.$inferSelect;
    evidenciaId: number | null;
  }> {
    // Historial (invariante 3): el vigente anterior pasa a vigente=false
    // conservando su fila y su evidencia; el nuevo estado es una fila
    // nueva (rastro completo de transiciones).
    await cliente
      .update(seguimientoSaber)
      .set({ vigente: false, updatedAt: new Date() })
      .where(
        and(
          eq(seguimientoSaber.matriculaId, matriculaId),
          eq(seguimientoSaber.comisionSaberId, comisionSaberId),
          eq(seguimientoSaber.vigente, true),
        ),
      );

    const ahora = new Date();
    const [nuevo] = await cliente
      .insert(seguimientoSaber)
      .values({
        matriculaId,
        comisionSaberId,
        estado,
        fecha: ahora,
        docenteId,
        vigente: true,
      })
      .returning();
    // returning() de un INSERT simple siempre trae una fila.
    const fila = nuevo as typeof seguimientoSaber.$inferSelect;

    let evidenciaId: number | null = null;
    if (evidencia !== undefined) {
      const [evid] = await cliente
        .insert(evidenciaSaber)
        .values({
          seguimientoId: fila.id,
          origenTipo: evidencia.origenTipo,
          origenId: evidencia.origenId ?? 0,
          fecha: ahora,
          resultado: evidencia.resultado ?? '',
        })
        .returning();
      evidenciaId = (evid as typeof evidenciaSaber.$inferSelect).id;
      await cliente
        .update(seguimientoSaber)
        .set({ evidenciaId, updatedAt: ahora })
        .where(eq(seguimientoSaber.id, fila.id));
    }

    return { seguimiento: fila, evidenciaId };
  }

  /**
   * T2 (S3/S4 + S1 de R2.1.1): vista de trayectoria de una matrícula — el
   * formulario acumulado. SIEMPRE acumulado (S3): todos los saberes del
   * catálogo de la comisión (auto-provisionado, idempotente) con su estado
   * vigente, agrupados por bloque → unidad → TEMA → saberes. Un saber
   * vinculado a varios temas aparece BAJO CADA TEMA con el MISMO estado (el
   * seguimiento es único por (matrícula, comisión_saber), L2: acreditar vía
   * un tema lo muestra apropiado en todos). Resumen (S4): conteos por saber
   * DISTINCTO — adeudados = TODOS los pendientes ('pendiente',
   * 'sin_evaluar' y sin registro, estado null); la marca de prioritario
   * (antes nodal mínimo, S3) sigue visible. NO es un informe: sin corte ni
   * snapshot congelado; es la trayectoria viva que alimentará el informe
   * futuro. Lectura para el docente de la comisión o Preceptoría (ADR 0008).
   */
  async trayectoria(
    usuario: UsuarioAutenticado,
    comisionId: number,
    matriculaId: number,
  ): Promise<Trayectoria> {
    const com = await this.curso.comisionO404(comisionId);
    await this.curso.exigirLecturaComision(usuario, comisionId);
    await this.exigirMatriculaVigente(this.db, com.divisionId, matriculaId);
    await this.saberes.asegurarComisionSaber(this.db, comisionId);

    const filas = await this.db
      .select({
        comisionSaberId: comisionSaber.id,
        estado: seguimientoSaber.estado,
        ultimaFecha: seguimientoSaber.fecha,
        ultimoDocenteId: seguimientoSaber.docenteId,
      })
      .from(comisionSaber)
      .leftJoin(
        seguimientoSaber,
        and(
          eq(seguimientoSaber.comisionSaberId, comisionSaber.id),
          eq(seguimientoSaber.matriculaId, matriculaId),
          eq(seguimientoSaber.vigente, true),
        ),
      )
      .where(eq(comisionSaber.comisionId, comisionId));

    const estadoPorComisionSaber = new Map<
      number,
      { estado: EstadoSeguimiento; ultimaFecha: Date; ultimoDocenteId: number }
    >();
    for (const f of filas) {
      if (f.estado !== null) {
        estadoPorComisionSaber.set(f.comisionSaberId, {
          estado: f.estado,
          ultimaFecha: f.ultimaFecha as Date,
          ultimoDocenteId: f.ultimoDocenteId as number,
        });
      }
    }

    const filasCatalogo = await this.saberes.filasCatalogo(this.db, comisionId);
    const sinTemaFilas = await this.saberes.saberesSinTema(this.db, comisionId);

    const saberDe = (f: {
      saberId: number;
      comisionSaberId: number;
      identificadorEstable: string;
      texto: string;
      nodalMinimo: boolean;
    }): SaberTrayectoria => {
      const vigente = estadoPorComisionSaber.get(f.comisionSaberId);
      return {
        id: f.saberId,
        comisionSaberId: f.comisionSaberId,
        identificadorEstable: f.identificadorEstable,
        texto: f.texto,
        nodalMinimo: f.nodalMinimo,
        prioritario: f.nodalMinimo,
        // null = sin registro (el formulario lo trata como sin_evaluar).
        estado: vigente?.estado ?? null,
        ultimaFecha: vigente?.ultimaFecha ?? null,
        ultimoDocenteId: vigente?.ultimoDocenteId ?? null,
      };
    };

    const { bloques } = agruparCatalogoPorTemas(
      filasCatalogo,
      (f: FilaCatalogoTema) =>
        saberDe({
          saberId: f.saberId as number,
          comisionSaberId: f.comisionSaberId as number,
          identificadorEstable: f.identificadorEstable as string,
          texto: f.texto as string,
          nodalMinimo: f.nodalMinimo as boolean,
        }),
    );
    const sinTema = sinTemaFilas.map(saberDe);

    // Resumen (S1 de R2.1.1): una fila por comision_saber = UN conteo por
    // saber DISTINCTO, sin importar cuántos temas lo vinculan.
    const nodalPorComisionSaber = new Map<number, boolean>();
    for (const f of filasCatalogo) {
      if (f.comisionSaberId !== null) {
        nodalPorComisionSaber.set(f.comisionSaberId, f.nodalMinimo ?? false);
      }
    }
    for (const f of sinTemaFilas) {
      nodalPorComisionSaber.set(f.comisionSaberId, f.nodalMinimo);
    }

    let apropiados = 0;
    let adeudados = 0;
    let nodalesAdeudados = 0;
    for (const f of filas) {
      if (f.estado === 'apropiado') {
        apropiados++;
      } else {
        // S4: pendiente, sin_evaluar y sin registro cuentan como adeudados.
        adeudados++;
        if (nodalPorComisionSaber.get(f.comisionSaberId) === true) {
          nodalesAdeudados++;
        }
      }
    }

    return {
      comisionId,
      matriculaId,
      bloques,
      sinTema,
      resumen: {
        apropiados,
        adeudados,
        nodalesAdeudados,
        prioritariosAdeudados: nodalesAdeudados,
      },
    };
  }

  /**
   * Matrícula vigente HOY en la división de la comisión (pauta de
   * inv. 7 de asistencia); 422 problem+json nombrando a la ofensora.
   */
  private async exigirMatriculaVigente(
    cliente: Cliente,
    divisionId: number,
    matriculaId: number,
  ): Promise<void> {
    const hoy = hoyISO();
    const [vigente] = await cliente
      .select({ id: matricula.id })
      .from(matricula)
      .where(
        and(
          eq(matricula.id, matriculaId),
          eq(matricula.divisionId, divisionId),
          lte(matricula.vigenciaDesde, hoy),
          or(isNull(matricula.vigenciaHasta), gte(matricula.vigenciaHasta, hoy)),
        ),
      )
      .limit(1);
    if (vigente === undefined) {
      throw new UnprocessableEntityException(
        `la matrícula ${String(matriculaId)} no pertenece a la división de la comisión o no está vigente hoy`,
      );
    }
  }
}

export interface SeguimientoRegistrado {
  id: number;
  matriculaId: number;
  comisionSaberId: number;
  estado: EstadoSeguimiento;
  fecha: Date;
  docenteId: number;
  vigente: boolean;
  evidenciaId: number | null;
}

/** T2: saber del formulario de trayectorias (S3/S4). */
export interface SaberTrayectoria {
  /** saber.id */
  id: number;
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  /** Alias de nodalMinimo (S3: «saber prioritario (antes nodal mínimo)»). */
  prioritario: boolean;
  /** null = sin registro (el formulario lo trata como sin_evaluar). */
  estado: EstadoSeguimiento | null;
  ultimaFecha: Date | null;
  ultimoDocenteId: number | null;
}

export interface Trayectoria {
  comisionId: number;
  matriculaId: number;
  bloques: Array<{
    /** programa_bloque.id */
    id: number;
    codigo: string;
    nombre: string;
    cuatrimestre: number;
    unidades: Array<{
      id: number;
      nombre: string;
      letraJerarquia: string | null;
      orden: number;
      temas: Array<{
        id: number;
        nombre: string;
        numeroJerarquia: number | null;
        orden: number;
        /** El saber aparece bajo cada tema vinculado con su ÚNICO estado
         * de seguimiento (S1 de R2.1.1, L2). */
        saberes: SaberTrayectoria[];
      }>;
    }>;
  }>;
  /** Saberes del catálogo sin vínculo a ningún tema (S1 de R2.1.1). */
  sinTema: SaberTrayectoria[];
  /** S4: adeudados = pendiente + sin_evaluar (+ sin registro), contados
   * por saber DISTINTO (no por tema). prioritariosAdeudados es alias de
   * nodalesAdeudados (S3). */
  resumen: {
    apropiados: number;
    adeudados: number;
    nodalesAdeudados: number;
    prioritariosAdeudados: number;
  };
}
