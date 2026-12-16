# Migraciones Drizzle — API

Schema fuente: `src/db/schema/` (config en `drizzle.config.ts`, dialecto PostgreSQL,
salida `apps/api/drizzle/`). Requiere `DATABASE_URL` en el entorno.

## Aplicar (up)

```bash
cd apps/api
DATABASE_URL=postgres://fatima:fatima_dev@localhost:5434/fatima bun run db:migrate
DATABASE_URL=postgres://fatima:fatima_dev@localhost:5434/fatima bun run db:seed
```

`drizzle-kit migrate` registra cada migración en `drizzle.__drizzle_migrations`, así que
re-ejecutarlo es idempotente (no re-aplica una migración ya aplicada).

## Revertir (down)

`drizzle-kit` no genera migraciones down; el down de la 0001 está versionado junto a ella:

```bash
psql "postgres://fatima:fatima_dev@localhost:5434/fatima" -v ON_ERROR_STOP=1 -f apps/api/drizzle/0001_initial_schema.down.sql
# y para volver a subir:
cd apps/api && DATABASE_URL=postgres://fatima:fatima_dev@localhost:5434/fatima bun run db:migrate
```

El down elimina las 52 tablas, los 4 tipos enum y la fila de la migración en el journal.
Es destructivo: solo para la base del piloto en desarrollo.

## Generar una migración nueva

```bash
cd apps/api
DATABASE_URL=postgres://fatima:fatima_dev@localhost:5434/fatima bun run db:generate --name=<nombre>
```
