import type { Rol } from '@fatima/shared';

/**
 * Nombres de cookies de sesión (ADR 0016): httpOnly/SameSite=Lax, sin
 * localStorage. El acceso viaja firmado como JWT; el refresh es un token
 * aleatorio guardado hasheado en la base.
 */
export const ACCESS_COOKIE = 'fatima-access';
export const REFRESH_COOKIE = 'fatima-refresh';

/** Claims del JWT de acceso (mínimos, ADR 0016). */
export interface JwtPayload {
  sub: number; // usuario.id
  rol: Rol;
  ver: number; // version_credenciales: versión vieja = token inválido (S4)
  iat?: number;
  exp?: number;
}

/**
 * Usuario autenticado disponible en req.user (lectura fresca de la base
 * hecha por JwtStrategy; nunca se confía solo en los claims del token).
 */
export interface UsuarioAutenticado {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  rol: Rol;
  versionCredenciales: number;
}
