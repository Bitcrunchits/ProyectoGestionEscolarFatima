import { Global, Module } from '@nestjs/common';
import { loadEnv, type Env } from './env';

/**
 * Provee el Env validado (ADR 0014: fail-fast) como inyección global.
 * main.ts valida el mismo esquema al boot; acá se revalida para que los
 * módulos reciban el objeto tipado sin re-leer process.env ad-hoc.
 */
export const ENV = Symbol('ENV');

@Global()
@Module({
  providers: [
    {
      provide: ENV,
      useFactory: (): Env => loadEnv(process.env),
    },
  ],
  exports: [ENV],
})
export class EnvModule {}
