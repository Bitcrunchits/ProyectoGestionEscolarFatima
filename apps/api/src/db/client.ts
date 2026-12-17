import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

/**
 * Cliente Drizzle sobre node-postgres (ADR 0004: PostgreSQL + Drizzle).
 * El pool se cierra explícitamente por quien lo crea (API o seed).
 */
export function createDatabase(databaseUrl: string, onPoolError?: (err: Error) => void) {
  const pool = new Pool({ connectionString: databaseUrl });
  // Un Pool sin listener 'error' termina el proceso si Postgres cierra una
  // conexión idle (evento 'error' sin manejar). Loguear y descartar.
  pool.on('error', (err) => {
    if (onPoolError) {
      onPoolError(err);
    }
  });
  const db = drizzle(pool, { schema });
  return { db, pool };
}

export type Database = ReturnType<typeof createDatabase>['db'];
