import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/env.module';
import type { Env } from '../config/env';
import { createDatabase, type Database } from './client';

/**
 * Provee el cliente Drizzle (ADR 0014: acceso a datos siempre por Drizzle).
 * Reutiliza createDatabase de src/db/client (pool + listener de errores),
 * única vía de construcción del cliente en la API.
 */
export const DB = Symbol('DB');

@Global()
@Module({
  providers: [
    {
      provide: DB,
      inject: [ENV],
      useFactory: (env: Env): Database =>
        createDatabase(env.DATABASE_URL, (err) => {
          // El pool sin listener 'error' termina el proceso si Postgres cierra
          // una conexión idle (ver comentario en createDatabase).
          // eslint-disable-next-line no-console
          console.error(`Error en el pool de Postgres: ${err.message}`);
        }).db,
    },
  ],
  exports: [DB],
})
export class DbModule {}
