import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import type { Request } from 'express';
import { AuthService } from '../auth.service';
import { loginSchema } from '../auth.controller';

/**
 * Estrategia de login por DNI + contraseña (S1, ADR 0016).
 * La verificación (bcryptjs + activo) y la auditoría de fallidos viven en
 * AuthService.validateUser; la estrategia sólo adapta passport-local.
 *
 * R3-LOGIN-DTO-BYPASS: passport-local corre ANTES que el handler y además
 * corta por su cuenta los campos faltantes (fail→Nest lo mapea a 401
 * genérico). La validación zod del DTO vive acá, en authenticate, para que
 * un body inválido responda 400 con detalle por campo (ADR 0015) — nunca
 * llega a validateUser (sin 500 incontrolado ni filas de audit falsas).
 */
@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy, 'local') {
  constructor(private readonly authService: AuthService) {
    super({ usernameField: 'dni', passwordField: 'password' });
  }

  // passport-local tipa options?: { badRequestMessage?: string }.
  override authenticate(req: Request, options?: unknown) {
    const parsed = loginSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      this.error(
        new BadRequestException(
          parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        ),
      );
      return;
    }
    super.authenticate(req, options as { badRequestMessage?: string });
  }

  async validate(dni: string, password: string) {
    const user = await this.authService.validateUser(dni, password);
    if (!user) {
      // Mensaje genérico: no revela si el DNI existe (ADR 0015).
      throw new UnauthorizedException('DNI o contraseña incorrectos');
    }
    return user;
  }
}
