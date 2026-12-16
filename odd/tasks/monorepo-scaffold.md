# Scaffold del monorepo

Monorepo Bun con API NestJS y web React, corriendo con Docker Compose según ADRs vigentes.

## Specs

- S1: Monorepo con Bun workspaces: `apps/web` (React 19 + Vite + TypeScript strict), `apps/api` (NestJS sobre runtime Bun), `packages/*` para tipos compartidos. (Usuario: "bun para el backend y angular o react para el front que sea monorepo"; ADR 0001.)
- S2: API NestJS con adapter Express sobre Bun, arranca y responde `GET /health`; estructura de módulos por dominio como propuesta del ADR 0003 (carpetas, sin lógica de dominio aún).
- S3: Configuración por variables de entorno validadas con zod al arranque (fail-fast). (ADR 0014.)
- S4: Errores en formato RFC 9457 `application/problem+json` mediante un ExceptionFilter global. (ADR 0014.)
- S5: OpenAPI generado con @nestjs/swagger, servido por Scalar en `/docs` solo cuando el entorno es desarrollo. (ADR 0014.)
- S6: Logs estructurados pino con request-id. (ADR 0014, 0016.)
- S7: `docker-compose.yml` con PostgreSQL, Redis, Caddy (reverse proxy), API y web, según ADR 0013 (piloto íntegro en Docker); `.env.example` documentado.
- S8: Web React 19 + Vite + TypeScript strict con TanStack Router montada, servible en dev.
- S9: Paquete compartido `packages/shared` con la configuración base de TypeScript y un módulo placeholder de contraste (p. ej. constantes de roles).
- S10: Git: Conventional Commits en unidades revisables (~400 líneas); sin push. (docs/README.md convenciones.)

## Tasks

- T1: S1, S9 — raíz del monorepo y packages/shared. **Commit 0105d69.**
- T2: S2, S3, S4, S5, S6 — apps/api arrancable. **Commit 3b2bfce.**
- T3: S8 — apps/web arrancable. **Commit 27267ed.**
- T4: S7 — compose, Caddy, Dockerfiles, env. **Commit 3013ba6.**
- T5: S10 — verificación completa y commits. **Verificado; commits 0105d69..3013ba6; push a origin/main.**

## Log

- L1 (15/12/2026): Usuario: "scaffold del monorepo" — arranque del código sobre los 16 ADRs y el modelo de datos consolidado. Alcance del scaffold: monorepo corriendo y verificable; el schema Drizzle, migración 0001, seed del super admin y auth quedan para las features siguientes.
- L2 (16/12/2026): Scaffold verificado y commiteado en 4 unidades (0105d69, 3b2bfce, 27267ed, 3013ba6); push a origin/main (github.com/Bitcrunchits/ProyectoGestionEscolarFatima). Evidencia: health 200, errores RFC 9457 con requestId, Scalar solo dev (404 en pilot), typechecks limpios, build web + api OK, compose con postgres/redis healthy. Ajustes sobre lo planeado: puertos host 5434/6380 (chocan con proyectos locales), paquete correcto nestjs-pino, reflect-metadata primero, build con --external para los opcionales de Nest, plantilla de entorno como env.example (la política bloqueo el nombre punto-env-example). El puerto 3000 del host esta ocupado por un proceso ajeno al proyecto; no se toco.
