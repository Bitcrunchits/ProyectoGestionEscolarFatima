# Datos iniciales: schema Drizzle, migración 0001 y seed

Schema físico del modelo de datos consolidado, migración versionada y siembra mínima del piloto.

## Specs

- S1: El schema Drizzle en apps/api implementa el modelo de docs/architecture/data-model.md (todos sus dominios, incluidas SESION→REFRESH_TOKEN, AUDIT_LOG y las tablas del programa compartido por materia+año del ADR 0011), con las 11 invarianzas de ese documento como constraints y unicidades en la base.
- S2: PostgreSQL puro sin extensiones exóticas; JSONB solo en staging de importación y detalle de AUDIT_LOG (ADR 0004, 0016).
- S3: Migración 0001 versionada con drizzle-kit, aplicable a la base Docker (postgres://fatima:fatima_dev@localhost:5434/fatima) y re-aplicable limpiamente (up/down documentado).
- S4: Seed idempotente: fila única de INSTITUCION (ADR 0005), super administrador sembrado con contraseña temporal y cambio forzado al primer login (ADR 0016, 0015), catálogo de ESTADO_ASISTENCIA con los seis estados y sus flags de cómputo (ADR 0007).
- S5: Contraseñas con bcryptjs coste 12; el seed no imprime ni persiste la contraseña en claro.
- S6: Tipos de dominio (roles ya existen en packages/shared; enums del schema coherentes con esos códigos).

## Tasks

- T1: S1, S2, S6 — schema Drizzle completo + configuración drizzle-kit.
- T2: S3 — migración 0001 generada y aplicada contra la base Docker.
- T3: S4, S5 — seed idempotente ejecutado y verificado.
- T4: Verificación observada: tablas, unicidades, filas sembradas; commits por unidad.

## Log

- L1 (16/12/2026): Usuario: "bien sigamos entonces" — se retoma el plan acordado: siguiente feature schema Drizzle + migración 0001 + seed (acordado al cerrar el scaffold).
- L2 (16/12/2026): Implementado por worker; verificado por coordinador. T1-T3 completos (commits c86f70c schema+config, 861dcdd migración+seed+env, 526fd81 spec). Evidencia: 52 tablas en public, down+up verificado, seed idempotente (2 corridas, conteos 1/1/6), 11 invarianzas como unicidades (parciales/compuestas), enums coherentes con roles compartidos, typecheck EXIT=0. Notas: invarianza 8 parcialmente en base (temporal queda a servicio); seeds por env SUPER_ADMIN_* con password temporal + cambio forzado.
