import { defineConfig } from 'drizzle-kit';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL es requerido para drizzle-kit (ej. postgres://fatima:fatima_dev@localhost:5434/fatima)',
  );
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url: databaseUrl },
  migrations: {
    table: '__drizzle_migrations',
    schema: 'drizzle',
    prefix: 'index',
  },
  strict: true,
  verbose: true,
});
