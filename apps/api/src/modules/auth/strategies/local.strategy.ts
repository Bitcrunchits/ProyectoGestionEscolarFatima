import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service';

/**
 * Estrategia de login por DNI + contraseña (S1, ADR 0016).
 * La verificación (bcryptjs + activo) y la auditoría de fallidos viven en
 * AuthService.validateUser; la estrategia sólo adapta passport-local.
 */
@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy, 'local') {
  constructor(private readonly authService: AuthService) {
    super({ usernameField: 'dni', passwordField: 'password' });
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
