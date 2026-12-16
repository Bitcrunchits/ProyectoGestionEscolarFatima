---
title: Despliegue del piloto — Docker Compose en un solo entorno
owner: TBD
sources:
  - docs/adr/0003-nestjs-modular-monolith-on-bun.md
  - docs/adr/0004-postgresql-drizzle-persistence.md
verified: 2a1c829
status: draft
---

# ADR 0013 — Despliegue del piloto con Docker Compose

## Status

Decidido (usuario, 15/12/2026): el piloto corre íntegramente con Docker; la migración a producción se hace cuando el sistema esté validado.

## Context

El sistema es una prueba piloto para validar funcionamiento — en especial la generación de los formularios de trayectoria de los alumnos, prioridad declarada de la institución — antes de pasarlo a uso profesional. Escala estimada: ~700 usuarios (alumnos y docentes), picos de 100–200 concurrentes. No hay infraestructura definida aún; la decisión de producción queda abierta hasta que el piloto esté afilado.

## Decision

- El **piloto corre con Docker Compose en un único entorno**: API (NestJS sobre Bun), web (React servida como estático) y PostgreSQL (volumen dedicado), todo en contenedores.
- La **migración a producción** se resuelve en el momento de la transición: PostgreSQL puro detrás de Drizzle (ADR 0004) permite mover con `pg_dump`/`pg_restore` a un VPS con Docker o a un servicio administrado (Neon/Supabase); solo cambia la connection string. El entorno de producción se formalizará en un ADR de despliegue propio cuando llegue la transición.
- Aun en piloto, los **backups diarios fuera de la máquina** se habilitan desde el arranque (dump automático → almacenamiento externo), porque los datos de prueba incluyen datos reales de alumnos cargados por la institución. Un backup que nunca se restauró no es un backup: se valida la restauración antes de la carga real.

## Alternatives considered

| Option | Why not (para el piloto) |
|---|---|
| Producción administrada desde el día 1 | Costo y fricción mayores para una etapa de prueba; la escala no lo exige todavía. |
| Postgres a mano sin Docker en el VPS | Más piezas que administrar que Compose, sin beneficio. |
| Serverless para la API | NestJS no encaja bien y el arranque en frío penaliza la firma de clases. |

## Consequences

- **Good:** un solo entorno replicable con un comando; cero costo fijo de nube durante el piloto; migración posterior barata por el Postgres puro detrás de Drizzle.
- **Bad:** el mismo host concentra app y datos durante el piloto; la disciplina de backups es condición de arranque, no un agregado posterior.
- **Follow-ups:** `docker-compose.yml` del piloto (API, web, Postgres, backup sidecar) en el scaffold; ADR de despliegue de producción en la transición (owner: infraestructura).
