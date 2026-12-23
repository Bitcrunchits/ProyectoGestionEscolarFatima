import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';

/**
 * Módulo de autenticación (ADR 0016/0015, S1-S8). Los guards globales
 * (JWT, roles, origen) se registran como APP_GUARD en AppRootModule para
 * controlar su orden de ejecución; acá viven las estrategias Passport y
 * el servicio que emite/rota/revoca tokens y audita.
 */
@Module({
  controllers: [AuthController],
  providers: [AuthService, LocalStrategy, JwtStrategy],
})
export class AuthModule {}
