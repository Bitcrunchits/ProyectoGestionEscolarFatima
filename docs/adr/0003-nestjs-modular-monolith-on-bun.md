---
title: 0003 — NestJS modular monolith sobre Bun
owner: TBD
sources:
  - TBD
verified: TBD (greenfield, no git history yet)
status: draft
---

# 0003. NestJS modular monolith sobre Bun

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (decisión explícita de arquitectura); equipo todavía no constituido
- **Affects:** contenedor `apps/api`; módulos de dominio; contrato OpenAPI consumido por `apps/web`

## Context

El DER separa el dominio en áreas con reglas propias: legajo y matrículas (§1),
ciclo lectivo, cursos y materias (§2), horarios, libro de aula y asistencia (§3),
matriz de evaluación e importación (§4), programa proyectado y ejecutado (§5),
saberes y nodales mínimos (§6), ficha del alumno e informes de trayectoria (§7) y
observaciones de comportamiento o convivencia (§8). La API debe validar invariantes
cruzadas, por ejemplo que la división de la matrícula pertenezca a la institución del
legajo y que los registros, incluso los importados de Moodle, correspondan a una comisión
de la misma división y ciclo lectivo (§1 del DER).

El usuario pidió **Bun para el backend** y una **arquitectura modular**, y eligió
**NestJS** por su estructura modular opinada y su inyección de dependencias.

## Decision

La API será un **monolito modular** en **NestJS** con adaptador **Express** corriendo sobre
el runtime **Bun**, con un módulo por dominio:

| Módulo | Responsabilidad | Sección del DER |
|---|---|---|
| `auth` | Autenticación, sesión y autorización por rol (matriz de permisos pendiente) | §8, *Consulta del legajo académico* |
| `legajo` / `académico` | Institución, ciclo lectivo, turno, ciclo formativo, curso, división, área, materia, comisión, asignación docente, legajo, matrícula | §1, §2 |
| `asistencia` | Bloque horario, asignación horaria, clase (libro de aula), día sin clase, asistencia y su corrección | §3 |
| `evaluación` | Columna de nota, registro de nota, revisión de correcciones, importación CSV/XLSX/ODS y staging | §4 |
| `programa` / `saberes` | Programa anual, programa bloque, unidad, tema, saber, nodal mínimo, propuesta de saber, seguimiento, evidencia y origen del saber | §5, §6 |
| `convivencia` | Observaciones de comportamiento por matrícula y comisión | §8 |
| `informes` | Corte de informe, informe de trayectoria, formularios de cierre y resumen de asistencia | §7 |

El contrato HTTP se expone como **OpenAPI** con `@nestjs/swagger`; el frontend genera su
cliente tipado desde ese contrato. No se usan tRPC ni Eden (esa pareja pertenecía a la
alternativa Elysia, descartada).

### Riesgo y plan de respaldo

NestJS está diseñado para Node. **Riesgo:** el runtime Bun puede presentar
incompatibilidades con NestJS o con alguna dependencia del ecosistema Node.

**Mitigación:** si esas incompatibilidades aparecen, se cambia el runtime de la API a
**Node** conservando Bun como gestor de paquetes y runner del monorepo. El cambio es de una
línea en los scripts de `apps/api` (`bun` → `node`), sin tocar el código de la aplicación.

> Inferred: que el cambio alcance con una línea depende de que la API no use APIs
> exclusivas de Bun; cualquier API de ese tipo debería aislarse para mantener el respaldo.

## Alternatives considered

| Option | Why not |
|---|---|
| Hono | Descartado por el usuario: se quiso la estructura modular y la inyección de dependencias que NestJS provee de fábrica. |
| Elysia | Descartado por el usuario; su ecosistema de cliente tipado es Eden/tRPC, y se eligió NestJS con OpenAPI. |
| tRPC o Eden como capa de contrato | Perdieron junto con Elysia: el contrato elegido es OpenAPI generado por `@nestjs/swagger`. |

## Consequences

- **Good:** límites explícitos por dominio con DI; una sola unidad de despliegue de API; contrato OpenAPI generado desde el código y cliente tipado en el frontend; el respaldo a Node no cambia la arquitectura.
- **Bad:** se acepta el riesgo de incompatibilidad Bun/NestJS hasta verificarlo con código real; mantener OpenAPI y el cliente generado como artefactos sincronizados; el monolito exige disciplina para no cruzar datos entre módulos.
- **Follow-ups:** verificar NestJS sobre Bun en el primer arranque (TBD); decidir el mecanismo de autenticación (JWT vs sesión) y la matriz de permisos; definir la convención de límites entre módulos.

## Open questions

- Mecanismo de autenticación e identidad (JWT vs sesión): TBD (owner: backend y arquitectura). **Resuelto** por [ADR 0006](0006-auth-cookie-session.md): sesión de servidor en PostgreSQL entregada en cookie `httpOnly`.
- Matriz de roles y permisos: TBD (owner: institución — Preceptoría y Dirección; el DER §8 deja pendiente detallar la matriz de permisos).
- Herramienta y comando de generación del cliente tipado desde OpenAPI: TBD (owner: equipo de desarrollo).
