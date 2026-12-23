import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { eq } from 'drizzle-orm';
import { DB } from '../../../db/db.module';
import type { Database } from '../../../db/client';
import { usuario } from '../../../db/schema';
import { ENV } from '../../../config/env.module';
import type { Env } from '../../../config/env';
import { ACCESS_COOKIE, type JwtPayload } from '../auth.constants';

/**
 * Estrategia JWT (S4): valida firma y vigencia del token (passport-jwt)
 * y además hace lectura fresca del usuario en la base. Un token con
 * version_credenciales vieja (cambio de contraseña / reset) queda inválido
 * sin esperar su vencimiento (ADR 0016). Nunca se confía en los claims
 * solos: req.user sale de la fila de usuario, no del payload.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    @Inject(ENV) env: Env,
    @Inject(DB) private readonly db: Database,
  ) {
    super({
      // El access JWT viaja en cookie httpOnly, no en header (ADR 0016).
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req) => {
          const cookies = (req as { cookies?: Record<string, string> } | undefined)?.cookies;
          return cookies?.[ACCESS_COOKIE] ?? null;
        },
      ]),
      ignoreExpiration: false,
      secretOrKey: env.JWT_ACCESS_SECRET,
    });
  }

  async validate(payload: JwtPayload) {
    const [user] = await this.db
      .select()
      .from(usuario)
      .where(eq(usuario.id, payload.sub))
      .limit(1);
    if (!user || !user.activo) {
      throw new UnauthorizedException('Sesión inválida');
    }
    if (payload.ver !== user.versionCredenciales) {
      // Token emitido antes del último cambio de contraseña (S3/S4).
      throw new UnauthorizedException('Credenciales actualizadas: inicie sesión nuevamente');
    }
    return {
      id: user.id,
      dni: user.dni,
      nombre: user.nombre,
      apellido: user.apellido,
      rol: user.rol,
      versionCredenciales: user.versionCredenciales,
    };
  }
}
