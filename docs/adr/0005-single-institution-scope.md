---
title: 0005 — Alcance de una sola institución
owner: TBD
sources:
  - TBD
verified: TBD (greenfield, no git history yet)
status: draft
---

# 0005. Alcance de una sola institución

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (decisión explícita de arquitectura); equipo todavía no constituido
- **Affects:** todos los módulos de dominio; esquema de base de datos y consultas

## Context

El DER modela `INSTITUCION` como entidad: conserva los legajos (§1), abre los ciclos
lectivos (§2), organiza las áreas de materias (§2) y la API valida que la división de una
matrícula pertenezca a la institución del legajo (§1). En la práctica, la institución que
usa el sistema es una sola y no hay un requisito cercano de multi-institución.

## Decision

El sistema atiende a **una sola institución** (single-tenant).

`INSTITUCION` sigue siendo una entidad modelada, con **una sola fila**, y las consultas
**no filtran por tenant**: la institución no forma parte de las condiciones de búsqueda de
legajos, comisiones, clases, notas ni informes.

## Alternatives considered

| Option | Why not |
|---|---|
| Multi-tenant desde el día 1 | No hay necesidad cercana; agrega filtrado por institución en cada consulta, cada restricción única y cada prueba. |
| Single-tenant "preparado para tenant" (identificador de institución en todas las tablas y consultas desde el inicio) | Costo moderado hoy por un escenario futuro no probado; se prefiere asumir el costo de rehacer consultas si el escenario aparece. |

## Consequences

- **Good:** consultas y restricciones únicas más simples; menos código de autorización por alcance; pruebas más directas.
- **Bad:** **consecuencia registrada:** escalar a múltiples instituciones más adelante exige rehacer las consultas (agregar el filtro por institución en cada una), revisar todas las restricciones únicas para incluir la institución y migrar los datos existentes.
- **Follow-ups:** definir cómo se siembra la fila única de `INSTITUCION` (migración o seed); revisar que los módulos accedan a la institución solo a través de la relación del legajo o del ciclo lectivo.

> Inferred: mientras la institución sea única, los datos de la fila de `INSTITUCION`
> (nombre, etc.) son los que la API usa para las validaciones del DER §1; el mecanismo de
> siembra no fue decidido.

## Open questions

- Mecanismo de siembra de la fila única de `INSTITUCION`: TBD (owner: equipo de backend).
