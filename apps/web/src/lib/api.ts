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
