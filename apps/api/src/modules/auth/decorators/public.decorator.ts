import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca una ruta como pública frente al JwtAuthGuard global (S4).
 * Login, refresh, logout, health y docs la usan.
 */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true) as unknown as MethodDecorator & ClassDecorator;
