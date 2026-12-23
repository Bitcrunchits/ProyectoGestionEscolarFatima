import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Request } from 'express';
import { ENV } from '../../../config/env.module';
import type { Env } from '../../../config/env';

/**
 * Capa 2 anti-CSRF (ADR 0015): valida la cabecera Origin en toda petición
 * que muta (no-GET). Se aplica como guard global registrado DESPUÉS del
 * JwtAuthGuard/RolesGuard vía APP_GUARD, así los 401/403 de autenticación
 * y autorización tienen precedencia; también cubre rutas @Public (login).
 * Origin ausente se permite (peticiones same-origin del navegador y curl);
 * la capa 1 es SameSite=Lax de las cookies y la capa 3 (token doble)
 * queda para los flujos que lo necesiten.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(context: ExecutionContext): boolean {
    const { method, headers } = context
      .switchToHttp()
      .getRequest<Request>();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }
    const origin = headers.origin;
    if (origin === undefined) {
      return true; // same-origin/curl: sin Origin no hay riesgo CSRF cross-site.
    }
    if (origin !== this.env.WEB_ORIGIN) {
      throw new ForbiddenException(
        `Origin no permitido (esperado ${this.env.WEB_ORIGIN})`,
      );
    }
    return true;
  }
}
