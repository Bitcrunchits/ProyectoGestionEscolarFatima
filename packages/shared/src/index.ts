/**
 * Roles del piloto (ADR 0009) y del super administrador sembrado (ADR 0016).
 * Single source of truth compartida entre API y web; la DB sembrará estos códigos.
 */
export const ROLES = {
  ADMIN: 'ADMIN',
  PRECEPTORIA: 'PRECEPTORIA',
  DOCENTE: 'DOCENTE',
} as const;

export type Rol = (typeof ROLES)[keyof typeof ROLES];

export const ROLES_LIST: readonly Rol[] = Object.values(ROLES);
