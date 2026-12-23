import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { AuthService, type UsuarioRow } from './auth.service';
import { Public } from './decorators/public.decorator';
import type { UsuarioAutenticado } from './auth.constants';

// ADR 0015: validación zod en todo DTO.
const loginSchema = z.object({
  dni: z.string().min(1, 'dni es requerido'),
  password: z.string().min(1, 'password es requerido'),
});

const cambiarContrasenaSchema = z.object({
  actual: z.string().min(1, 'actual es requerido'),
  nueva: z.string().min(1, 'nueva es requerido'),
});

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * S1: login por DNI + contraseña. Público (sin sesión previa) y con
   * throttle estricto 5/min por IP (ADR 0015).
   */
  @Public()
  @UseGuards(AuthGuard('local'))
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(
    @Body() body: unknown,
    @Req() req: Request & { user?: unknown },
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
    }
    // El LocalStrategy ya validó credenciales; req.user es la fila de usuario.
    return this.authService.login(req.user as UsuarioRow, res);
  }

  /** S2: rotación de refresh + renovación de access (público por diseño). */
  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.refresh(req, res);
  }

  /** S2: revoca el refresh y limpia cookies (público: cierra aunque el access venza). */
  @Public()
  @HttpCode(200)
  @Post('logout')
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.logout(req, res);
  }

  /** S2: usuario autenticado (requiere access válido). */
  @Get('me')
  me(@Req() req: RequestConUsuario) {
    return this.authService.me(req.user as UsuarioAutenticado);
  }

  /** S3: cambio de contraseña autenticado (requiere access válido). */
  @HttpCode(200)
  @Post('cambiar-contrasena')
  cambiarContrasena(
    @Body() body: unknown,
    @Req() req: RequestConUsuario,
  ) {
    const parsed = cambiarContrasenaSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
    }
    return this.authService.cambiarContrasena(
      (req.user as UsuarioAutenticado).id,
      parsed.data,
    );
  }
}
