import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_LIST, type Rol } from '@fatima/shared';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { UsuarioAutenticado } from '../auth.constants';

/**
 * Guard de roles (S4, ADR 0009): sin @Roles(...) la ruta sólo exige
 * autenticación; con @Roles(...) exige además que el rol del usuario
 * autenticado (lectura fresca de la base, no claim) esté en la lista.
 * Corre tras el JwtAuthGuard global: si llegó acá, hay req.user.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Rol[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) {
      return true;
    }
    const request = context.switchToHttp().getRequest<{
      user?: UsuarioAutenticado;
    }>();
    const rol = request.user?.rol;
    if (!rol || !roles.includes(rol)) {
      throw new ForbiddenException(
        `Se requiere rol ${roles.join(' o ')} (roles válidos: ${ROLES_LIST.join(', ')})`,
      );
    }
    return true;
  }
}
