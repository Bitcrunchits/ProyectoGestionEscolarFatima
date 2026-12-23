import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Inject,
  UnauthorizedException,
} from '@nestjs/common';
import { compare, hash as bcryptHash } from 'bcryptjs';
import type { Rol } from '@fatima/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { sign as jwtSign, type SignOptions } from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { DB } from '../../db/db.module';
import type { Database } from '../../db/client';
import { auditLog, refreshToken, usuario } from '../../db/schema';
import { ttlToMs, type Env } from '../../config/env';
import { ENV } from '../../config/env.module';
import { ACCESS_COOKIE, REFRESH_COOKIE, type JwtPayload } from './auth.constants';

// ADR 0015: bcryptjs (JS puro) con coste 12; longitud mínima 10, sin reglas
// de composición (NIST SP 800-63B).
const BCRYPT_COST = 12;
const PASSWORD_MIN_LENGTH = 10;
// Refresh token aleatorio: 48 bytes → 96 caracteres hex (ADR 0016).
const REFRESH_BYTES = 48;

export interface UsuarioRow {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  rol: Rol;
  activo: boolean;
  versionCredenciales: number;
  debeCambiarContrasena: boolean;
  passwordHash: string;
}

function respuestaUsuario(u: UsuarioRow) {
  return {
    id: u.id,
    dni: u.dni,
    nombre: u.nombre,
    apellido: u.apellido,
    rol: u.rol,
    debeCambiarContrasena: u.debeCambiarContrasena,
  };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** S1: verificación de credenciales por DNI + bcryptjs + activo. */
  async validateUser(dni: string, password: string): Promise<UsuarioRow | null> {
    const [user] = await this.db
      .select()
      .from(usuario)
      .where(eq(usuario.dni, dni))
      .limit(1);
    const ok = user !== undefined && (await compare(password, user.passwordHash));
    if (!ok) {
      // S6: auditoría del intento fallido con el DNI intentado; jamás el
      // password ni su hash en detalle.
      await this.auditar({
        autorId: user?.id ?? null,
        accion: 'login_fallido',
        recursoId: dni,
        detalle: { dni },
      });
      return null;
    }
    if (!user.activo) {
      await this.auditar({
        autorId: user.id,
        accion: 'login_fallido',
        recursoId: user.dni,
        detalle: { dni, motivo: 'inactivo' },
      });
      return null;
    }
    return user;
  }

  /** S1: emite access JWT + refresh hasheado, ambos en cookies httpOnly. */
  async login(user: UsuarioRow, res: Response) {
    const access = this.emitirAccess(user);
    const refreshRaw = await this.emitirRefresh(user.id);
    this.setCookies(res, access, refreshRaw);
    await this.auditar({
      autorId: user.id,
      accion: 'login_ok',
      recursoId: user.dni,
      detalle: { dni: user.dni },
    });
    return { usuario: respuestaUsuario(user) };
  }

  /**
   * S2: rota el refresh presentado (revoca la fila usada, emite una nueva)
   * y renueva el access. Fila ausente/revocada/expirada = 401.
   */
  async refresh(req: Request, res: Response) {
    const presented = this.leerCookie(req, REFRESH_COOKIE);
    if (!presented) {
      throw new UnauthorizedException('Sesión no encontrada');
    }
    const tokenHash = this.hashRefresh(presented);
    const now = new Date();
    // Rotación (ADR 0016): la revocación es ATÓMICA y condicional — solo gana
    // la primera petición; un refresh concurrente con el mismo token ve 0
    // filas afectadas y se rechaza como replay (riesgo item 4, concurrencia).
    const rotacion = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(refreshToken)
        .where(eq(refreshToken.tokenHash, tokenHash))
        .limit(1);
      if (!current || current.revocadoEn !== null || current.expiraEn <= now) {
        throw new UnauthorizedException('Refresh inválido o expirado');
      }
      const revocadas = await tx
        .update(refreshToken)
        .set({ revocadoEn: now })
        .where(
          and(
            eq(refreshToken.id, current.id),
            isNull(refreshToken.revocadoEn),
          ),
        )
        .returning({ id: refreshToken.id });
      if (revocadas.length === 0) {
        // Otra petición rotó primero: este token ya no es válido.
        throw new UnauthorizedException('Refresh inválido o expirado');
      }
      const [user] = await tx
        .select()
        .from(usuario)
        .where(eq(usuario.id, current.usuarioId))
        .limit(1);
      if (!user || !user.activo) {
        throw new UnauthorizedException('Sesión inválida');
      }
      const nuevoRaw = randomBytes(REFRESH_BYTES).toString('hex');
      await tx.insert(refreshToken).values({
        usuarioId: user.id,
        tokenHash: this.hashRefresh(nuevoRaw),
        expiraEn: new Date(Date.now() + ttlToMs(this.env.JWT_REFRESH_TTL)),
      });
      return { user, nuevoRaw };
    });
    const access = this.emitirAccess(rotacion.user);
    this.setCookies(res, access, rotacion.nuevoRaw);
    return { usuario: respuestaUsuario(rotacion.user) };
  }

  /** S2: revoca el refresh presentado (si hay) y limpia ambas cookies. */
  async logout(req: Request, res: Response) {
    const presented = this.leerCookie(req, REFRESH_COOKIE);
    let autorId: number | null = null;
    let refreshRevocado = false;
    if (presented) {
      const tokenHash = this.hashRefresh(presented);
      const revoked = await this.db
        .update(refreshToken)
        .set({ revocadoEn: new Date() })
        .where(
          and(eq(refreshToken.tokenHash, tokenHash), isNull(refreshToken.revocadoEn)),
        )
        .returning({ id: refreshToken.id, usuarioId: refreshToken.usuarioId });
      if (revoked.length > 0) {
        autorId = revoked[0]!.usuarioId;
        refreshRevocado = true;
      }
    }
    res.clearCookie(ACCESS_COOKIE, this.cookieOptions());
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    // S6: logout auditable (autor, acción, fecha; detalle sin secretos).
    await this.auditar({
      autorId,
      accion: 'logout',
      recursoId: null,
      detalle: { refreshRevocado },
    });
    return { ok: true };
  }

  /** S2: usuario autenticado, con lectura fresca de la base. */
  async me(userAutenticado: { id: number }) {
    const [user] = await this.db
      .select()
      .from(usuario)
      .where(eq(usuario.id, userAutenticado.id))
      .limit(1);
    if (!user || !user.activo) {
      throw new UnauthorizedException('Sesión inválida');
    }
    return { usuario: respuestaUsuario(user) };
  }

  /**
   * S3: cambio de contraseña autenticado — verifica la actual, aplica
   * bcryptjs coste 12, apaga debe_cambiar_contrasena, incrementa
   * version_credenciales (invalida tokens viejos) y revoca todos los
   * refresh activos del usuario.
   */
  async cambiarContrasena(
    usuarioId: number,
    dto: { actual: string; nueva: string },
  ) {
    if (dto.nueva.length < PASSWORD_MIN_LENGTH) {
      throw new BadRequestException(
        `La nueva contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`,
      );
    }
    const [user] = await this.db
      .select()
      .from(usuario)
      .where(eq(usuario.id, usuarioId))
      .limit(1);
    if (!user) {
      throw new UnauthorizedException('Sesión inválida');
    }
    const ok = await compare(dto.actual, user.passwordHash);
    if (!ok) {
      // 401 RFC 9457 (problem+json via ProblemDetailsFilter).
      throw new UnauthorizedException('Contraseña actual incorrecta');
    }
    const nuevoHash = await bcryptHash(dto.nueva, BCRYPT_COST);
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(usuario)
        .set({
          passwordHash: nuevoHash,
          debeCambiarContrasena: false,
          versionCredenciales: sql`${usuario.versionCredenciales} + 1`,
        })
        .where(eq(usuario.id, usuarioId));
      // Revoca TODOS los refresh activos del usuario (ADR 0016).
      await tx
        .update(refreshToken)
        .set({ revocadoEn: now })
        .where(
          and(eq(refreshToken.usuarioId, usuarioId), isNull(refreshToken.revocadoEn)),
        );
    });
    await this.auditar({
      autorId: usuarioId,
      accion: 'cambio_contrasena',
      recursoId: String(usuarioId),
      detalle: {},
    });
    return { ok: true };
  }

  // --- piezas internas ---

  private emitirAccess(user: UsuarioRow): string {
    const payload: JwtPayload = {
      sub: user.id,
      rol: user.rol,
      ver: user.versionCredenciales,
    };
    return jwtSign(payload, this.env.JWT_ACCESS_SECRET, {
      // TTL validado por envSchema con formato <n><s|m|h|d>; el tipo de
      // @types/jsonwebtoken exige su unión de plantillas, de ahí el cast.
      expiresIn: this.env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
    });
  }

  /**
   * S1: refresh aleatorio (no JWT) cuya única copia persistida es su hash
   * SHA-256 con pepper JWT_REFRESH_SECRET: un robo de la base no permite
   * secuestrar sesiones activas (ADR 0016).
   */
  private async emitirRefresh(usuarioId: number): Promise<string> {
    const raw = randomBytes(REFRESH_BYTES).toString('hex');
    const expiresAt = new Date(Date.now() + ttlToMs(this.env.JWT_REFRESH_TTL));
    await this.db
      .insert(refreshToken)
      .values({ usuarioId, tokenHash: this.hashRefresh(raw), expiraEn: expiresAt });
    return raw;
  }

  private hashRefresh(raw: string): string {
    return createHash('sha256').update(`${this.env.JWT_REFRESH_SECRET}:${raw}`).digest('hex');
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      // Secure solo fuera de desarrollo (dev corre en HTTP, ADR 0015/0016).
      secure: this.env.NODE_ENV !== 'development',
      path: '/',
    };
  }

  private setCookies(res: Response, access: string, refreshRaw: string) {
    res.cookie(ACCESS_COOKIE, access, {
      ...this.cookieOptions(),
      maxAge: ttlToMs(this.env.JWT_ACCESS_TTL),
    });
    res.cookie(REFRESH_COOKIE, refreshRaw, {
      ...this.cookieOptions(),
      maxAge: ttlToMs(this.env.JWT_REFRESH_TTL),
    });
  }

  private leerCookie(req: Request, name: string): string | undefined {
    return (req.cookies as Record<string, string> | undefined)?.[name];
  }

  /** S6: inserción de audit_log vía Drizzle (sin secretos en detalle). */
  private async auditar(entry: {
    autorId: number | null;
    accion: string;
    recursoId: string | null;
    detalle: Record<string, unknown>;
  }) {
    await this.db.insert(auditLog).values({
      autorId: entry.autorId,
      accion: entry.accion,
      recurso: 'usuario',
      recursoId: entry.recursoId,
      detalle: entry.detalle,
    });
  }
}
