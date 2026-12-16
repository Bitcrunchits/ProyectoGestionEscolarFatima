import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { HealthModule } from './modules/health/health.module';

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
    HealthModule,
  ],
  providers: [ProblemDetailsFilter],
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
