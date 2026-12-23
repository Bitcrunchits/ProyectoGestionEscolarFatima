/**
 * Cliente HTTP mínimo para la API (ADR 0016): la sesión vive SOLO en
 * cookies httpOnly (fatima-access / fatima-refresh); no se guarda nada
 * en localStorage/estado — `GET /auth/me` es la fuente de verdad.
 */

export interface UsuarioSesion {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  rol: string;
  debeCambiarContrasena: boolean;
}

/** fetch contra la API vía el proxy de Vite (mismo origen en dev). */
export function apiFetch(ruta: string, init?: RequestInit): Promise<Response> {
  return fetch(`/api/v1${ruta}`, {
    ...init,
    credentials: 'include',
    ...(init?.body !== undefined
      ? { headers: { 'Content-Type': 'application/json', ...init?.headers } }
      : {}),
  });
}

/**
 * Lee el `detail` de una respuesta RFC 9457 problem+json de la API;
 * cae a un mensaje genérico si el cuerpo no es el esperado.
 */
export async function leerDetalleProblema(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body?.detail === 'string' && body.detail.length > 0) {
      return body.detail;
    }
  } catch {
    // cuerpo vacío o no-JSON
  }
  return `Error ${res.status} al llamar ${res.url}`;
}

/* ── Tipos de la API del curso (T4/S6) ───────────────────────────────── */

/** Envelope de listas paginadas offset (ADR 0014/S5). */
export interface Pagina<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Comisión asignada al docente (S3, GET /me/materias). */
export interface MateriaAsignada {
  id: number;
  materia: { id: number; nombre: string };
  area: { id: number; nombre: string };
  division: { id: number; nombre: string };
  curso: { id: number; numero: number };
  cicloLectivo: { id: number; anio: number };
}

/** Clase del libro de aula (S4, GET /comisiones/:id/clases). */
export interface ClaseItem {
  id: number;
  comisionId: number;
  divisionId: number;
  numero: number;
  fecha: string;
  duracionEfectiva: number | null;
  actividadRealizada: string | null;
  observaciones: string | null;
  firma: boolean;
  firmaFecha: string | null;
  docenteId: number;
}

/** Fila de la toma de lista (S4, GET /clases/:id): una por matrícula vigente. */
export interface AsistenciaRow {
  matriculaId: number;
  alumno: { id: number; nombre: string; apellido: string };
  estado: { id: number; codigo: string; nombre: string } | null;
  corregidoPorId: number | null;
  corregidoEn: string | null;
  estadoAnteriorId: number | null;
}

/** Detalle de clase con su toma de lista completa. */
export interface DetalleClase {
  clase: ClaseItem;
  comision: MateriaAsignada | null;
  asistencia: AsistenciaRow[];
}

/** Matrícula vigente de la nómina (S2, GET /divisiones/:id/nomina). */
export interface RegistroNomina {
  id: number;
  legajoId: number;
  divisionId: number;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
  alumno: { id: number; nombre: string; apellido: string };
}

/** Fecha ISO YYYY-MM-DD de HOY (para el default de «Abrir clase»). */
export function hoyISO(): string {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${String(ahora.getFullYear())}-${mes}-${dia}`;
}

/**
 * Estado del catálogo estado_asistencia (ADR 0007), servido por
 * GET /api/v1/estados-asistencia.
 */
export type EstadoAsistencia = {
  id: number;
  codigo: string;
  nombre: string;
  cuentaComoFalta: boolean;
  computoPendiente: boolean;
};
