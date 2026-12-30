import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { EnvModule } from './config/env.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { EstructuraModule } from './modules/estructura/estructura.module';
import { LegajoModule } from './modules/legajo/legajo.module';
import { CursoModule } from './modules/curso/curso.module';
import { ProgramaModule } from './modules/programa/programa.module';
import { SaberesModule } from './modules/saberes/saberes.module';
import { HorarioModule } from './modules/horario/horario.module';
import { RegistrosModule } from './modules/registros/registros.module';
import { ValorNotaModule } from './modules/valor-nota/valor-nota.module';
import { CierresModule } from './modules/cierres/cierres.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from './modules/auth/guards/roles.guard';
import { OriginGuard } from './modules/auth/guards/origin.guard';

/**
 * Raíz de la API: monolito modular (ADR 0003). Los módulos de dominio
 * (auth, legajo, asistencia, evaluación, programa, convivencia, informes)
 * se registran acá a medida que se construyen.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'development' ? 'debug' : 'info',
        genReqId: (req) =>
          req.headers['x-request-id'] ?? crypto.randomUUID(),
        customProps: () => ({ context: 'http' }),
        autoLogging: true,
      },
    }),
    // Throttle moderado global 100/min por IP (ADR 0015); el login ajusta
    // su propio límite estricto 5/min con @Throttle (S5).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    EnvModule,
    DbModule,
    HealthModule,
    AuthModule,
    EstructuraModule,
    LegajoModule,
    CursoModule,
    ProgramaModule,
    SaberesModule,
    HorarioModule,
    RegistrosModule,
    ValorNotaModule,
    CierresModule,
  ],
  providers: [
    ProblemDetailsFilter,
    // Orden de guards globales: throttler → JWT → roles → origen.
    // Así 429 (abuso) y 401 (sin sesión) tienen precedencia sobre 403,
    // y la validación de Origin corre después de autenticar/autorizar (S5).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
  ],
})
export class AppRootModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // La asignación del request-id de pino al request Express la usa el
    // ProblemDetailsFilter para devolver requestId en cada error (ADR 0016).
    consumer.apply(
      (req: { id?: string } & Record<string, unknown>, res: unknown, next: () => void) => {
        next();
      },
    );
  }
}
