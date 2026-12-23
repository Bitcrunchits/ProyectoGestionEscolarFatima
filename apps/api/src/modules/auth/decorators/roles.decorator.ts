import { SetMetadata } from '@nestjs/common';
import { ROLES, type Rol } from '@fatima/shared';

export const ROLES_KEY = 'roles';

/**
 * Declara los roles autorizados de una ruta (S4, ADR 0009). Los códigos
 * provienen de ROLES en @fatima/shared (única fuente de verdad).
 * Ej.: @Roles(ROLES.ADMIN)
 */
export const Roles = (...roles: Rol[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles) as unknown as MethodDecorator & ClassDecorator;
