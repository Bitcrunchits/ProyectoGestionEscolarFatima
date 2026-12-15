---
title: 0001 — Monorepo con Bun workspaces
owner: TBD
sources:
  - TBD
verified: TBD (greenfield, no git history yet)
status: draft
---

# 0001. Monorepo con Bun workspaces

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (decisión explícita de arquitectura); equipo todavía no constituido
- **Affects:** estructura del repositorio; contenedores `apps/web` y `apps/api` ([c4-containers](../architecture/c4-containers.md))

## Context

Proyecto greenfield: todavía no existe código; la única fuente funcional es
[DER_Computacion.md](../../DER_Computacion.md), cuyo *Alcance del piloto* se concentra
en **Computación por división y ciclo lectivo** (nómina, libro de aula, asistencia,
importación de notas y del programa, comparación con el programa ejecutado e informes de trayectoria).

El dominio que describe el DER es el mismo en las dos puntas del sistema: el frontend
muestra y edita exactamente las entidades y reglas que valida el backend
(`MATRICULA`, `COMISION`, `COLUMNA_NOTA`, `REGISTRO_NOTA`, `SABER`, según §1, §4 y §6 del DER).
Además, el contrato HTTP se genera desde OpenAPI ([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)).
El usuario pidió explícitamente **un monorepo** y **Bun** para el proyecto.

## Decision

Usaremos un monorepo administrado con **Bun workspaces**:

- `apps/web`: SPA React ([ADR 0002](0002-react-19-vite-frontend.md)).
- `apps/api`: API NestJS sobre Bun ([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)).
- `packages/*`: paquetes de tipos de dominio y contratos compartidos entre web y api.

Bun es el gestor de paquetes y el runner de tareas del monorepo.

> Inferred: los nombres y el contenido exacto de cada paquete de `packages/*` (por ejemplo,
> si los tipos de dominio y el cliente generado desde OpenAPI viven en un solo paquete o en
> dos) no fueron decididos en la sesión de decisión; quedan como trabajo derivado.

## Alternatives considered

| Option | Why not |
|---|---|
| Turborepo (u otro orquestador de tareas) | Innecesario a esta escala: un solo equipo, dos aplicaciones y un puñado de paquetes; Bun workspaces ya resuelve instalación y ejecución de tareas. |
| Repositorios separados (web y api) | El usuario quería un monorepo; compartir tipos de dominio y el contrato generado entre repositorios costaría versionado y sincronización permanentes. |

## Consequences

- **Good:** un único `install`, un solo pipeline de verificación y tipos/contratos compartidos sin publicar paquetes.
- **Bad:** el repositorio crece junto y exige disciplina en los límites entre módulos y paquetes; web y api comparten versiones de herramientas; las tareas de CI deben acotarse por aplicación.
- **Follow-ups:** definir el contenido de `packages/*`; definir scripts raíz; definir CI (ver preguntas abiertas en [c4-containers](../architecture/c4-containers.md)).
