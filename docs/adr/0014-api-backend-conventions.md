---
title: Convenciones de API y backend del piloto
owner: TBD
sources:
  - docs/adr/0003-nestjs-modular-monolith-on-bun.md
  - docs/adr/0004-postgresql-drizzle-persistence.md
  - docs/adr/0006-auth-cookie-session.md
  - docs/adr/0009-pilot-minimal-roles.md
verified: 88c28d2
status: draft
---

# ADR 0014 — Convenciones de API y backend del piloto

## Status

Decidido (usuario, 15/12/2026, con alternativas evaluadas por el coordinador).

## Decision

- **Versionado:** por URL — `GET /api/v1/ciclos-lectivos`, `GET /api/v1/comisiones/12/clases`. `v1` coexiste con `v2` si alguna vez hay que romper contrato. NestJS: prefijo global `api/v1` y rutas anidadas por recurso.
- **Recursos:** REST plural en kebab-case, anidado donde el DER manda (clases dentro de comisión). Lectura y escritura separan roles: solo el super administrador y Preceptoría crean datos maestros (ADR 0009, 0010).
- **Formato JSON:** `camelCase`; fechas ISO 8601 en UTC; el frontend localiza la presentación.
- **Validación:** zod en toda entrada; 400 con detalle por campo inválido.
- **Errores:** **RFC 9457** (`application/problem+json`) con `type/title/status/detail` y campos extra (`fields`) para detalle por campo. Un `ExceptionFilter` global lo produce para toda la API; Scalar lo documenta nativamente.
- **Paginación:** **offset** — `GET /api/v1/alumnos?page=2&pageSize=50` → `{ data: [...], meta: { page, pageSize, total, totalPages } }`, con orden determinista y `pageSize` acotado (máx. 100). Responde a las grillas administrativas (matrículas, columnas, informes) donde el usuario salta a una página y necesita el total.
- **Documentación:** OpenAPI generado por `@nestjs/swagger` es la fuente de verdad; **Scalar** lo sirve en `/docs` **solo en desarrollo** (piloto y producción lo deshabilitan). Tags por dominio (Auth, Legajos, Asistencia, Evaluación, Programa, Convivencia, Informes) y no por controller; quick start orientado al flujo de sesión en cookie (ADR 0006), sin Bearer; sin secretos reales en ejemplos.
- **Cliente tipado:** el frontend consume un cliente generado desde el OpenAPI de la API, no fetch a mano.
- **Archivos de importación:** multipart con límite de 10 MB; el piloto procesa los lotes de forma **sincrónica** (lotes por comisión, volúmenes chicos); cola de jobs solo si la realidad lo exige.
- **Operación mínima:** logs estructurados (pino) con request-id; `/health` para el Compose (ADR 0013); variables de entorno validadas con zod al arranque (fail-fast).
- **Borrado:** físico solo donde no hay historial exigido; notas, asistencia, seguimiento e informes conservan historial por diseño del modelo (docs/architecture/data-model.md). Unicidad violada responde 409 (RFC 9457).

## Alternatives considered

| Option | Why not |
|---|---|
| Versionado sin `/v1` (evolución en el lugar) | Válida para un solo consumidor, pero el contrato queda implícito; con `/v1` el cliente generado es explícito. |
| Paginación por cursor | Escala mejor con datos mutables, pero las grillas de escuela tienen orden fijo y necesitan total y salto a página; el cursor complica QA y UI sin beneficio a esta escala. |
| Envelope de error propio (`{ error: { code, message } }`) | Control total, pero reinventa un estándar: Scalar y las herramientas no lo conocen y cada endpoint puede divergir. |
| Scalar abierto en todos los entornos | Comodidad máxima, pero expone el contrato completo fuera de desarrollo; el usuario eligió solo dev. |
| Bearer/JWT en la documentación | No corresponde: la autenticación del piloto es sesión en cookie (ADR 0006). |

## Consequences

- **Good:** contrato explícito y navegable en dev; errores y paginación uniformes desde el primer endpoint; el filtro global y el interceptor del front son código que se escribe una vez.
- **Bad:** la paginación offset con orden determinista exige índice por la columna de orden en las listas grandes; el formato estándar fija nombres de campos de error.
- **Follow-ups:** ExceptionFilter RFC 9457 y envelope de paginación como módulo compartido en el scaffold; generación del cliente tipado (owner: equipo de desarrollo); si el piloto crece, reevaluar cursor para listas históricas largas.
