---
title: 0008 — Corrección de asistencia por Preceptoría con ventana autorizada y auditoría
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/00_LEER_PRIMERO.md
verified: 954482d
status: draft
---

# 0008. Corrección de asistencia por Preceptoría con ventana autorizada y auditoría

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** módulo `asistencia`; permisos de Preceptoría sobre los registros de asistencia

## Context

Dos fuentes vigentes se contradicen de forma directa:

- El **DER v8** (§3, L116): «Cada docente registra su propia asistencia en las clases que
  dicta. **Preceptoría puede corregir esos registros**. Se propone guardar quién hizo cada
  modificación, cuándo y qué estado cambió.»
- La **Estructura v9** ([Estructura_Organizativa_Confirmada.md](../../doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md),
  L47): «Controla la asistencia y consulta las faltas y sus justificaciones en esos grupos.
  **El acceso a los registros de asistencia y justificaciones es de consulta**», dentro del
  alcance limitado a las divisiones asignadas (L46).

El mapa de fuentes ([00_LEER_PRIMERO.md](../../doc_source/00_LEER_PRIMERO.md)) manda usar el DER v8
y revisar el historial cuando un documento anterior describe otra regla; aquí la institución
pidió conservar la corrección que el DER define, pero acotada.

## Decision

La corrección de la asistencia registrada por el docente queda permitida para Preceptoría,
pero **condicionada a una autorización**:

- **Consulta siempre habilitada:** Preceptoría consulta la asistencia, las faltas y sus
  justificaciones de sus divisiones asignadas (Estructura v9, L46-L47).
- **Corrección con ventana de autorización:** Preceptoría corrige solo dentro de una
  autorización otorgada por **Jefatura de Preceptoría**, otorgada caso por caso o como ventana
  de tiempo (por ejemplo, los primeros N días hábiles).
- **Auditoría de cada corrección:** se guarda autor, fecha y estado anterior (DER §3, L116:
  «quién hizo cada modificación, cuándo y qué estado cambió»).
- El docente registra la asistencia de las clases que dicta (DER §3, L116).

## Alternatives considered

| Option | Why not |
|---|---|
| DER §3 literal: Preceptoría corrige sin límites | Contradice la Estructura v9 L47, que declara el acceso de consulta; la institución pidió acotar la corrección. |
| Estructura v9 literal: Preceptoría solo consulta | Pierde la corrección que el DER §3 define y que la institución necesita para errores de carga del docente. |

## Consequences

- **Good:** la consulta queda siempre disponible; la corrección queda acotada y auditada; el historial de cambios de estado permite reconstruir quién cambió qué.
- **Bad:** Preceptoría no puede corregir un error fuera de la ventana autorizada; aparece una entidad de autorización y una ventana de tiempo que configurar.
- **Follow-ups:** modelar la autorización de corrección y su auditoría (autor, fecha, estado anterior y estado nuevo).

> Inferred: como el piloto no incluye el rol Jefatura de Preceptoría
> ([ADR 0009](0009-pilot-minimal-roles.md)), la ventana de corrección no tiene otorgante
> definido en el piloto; queda como pregunta abierta.

## Open questions

- Mecanismo y longitud de la ventana de corrección (caso por caso, ventana de N días hábiles u otro): TBD (owner: institución / Jefatura de Preceptoría).
- Quién otorga la autorización en el piloto, sin el rol Jefatura de Preceptoría: TBD (owner: institución).
