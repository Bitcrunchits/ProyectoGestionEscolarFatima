---
title: 0007 — Catálogo de asistencia sembrado con seis estados
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# 0007. Catálogo de asistencia sembrado con seis estados

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** catálogo `ESTADO_ASISTENCIA` y módulos `asistencia` e `informes`

## Context

Dos fuentes describen el catálogo de estados de asistencia y ninguna coincide del todo con la
otra:

- El **Diseño funcional** (extracción de texto `/tmp/diseno_funcional.txt`, L140) fija
  **cinco estados iniciales**: Presente, Ausente, Llegada tarde, Ausente justificado y Ausente
  injustificado; la institución puede configurar otro y una justificación admite motivo, medio
  y fecha del respaldo. La **Estructura v9** (*Asistencia e informes*, L106-L110) repite esos
  cinco estados, aclara que **Ausente** sirve para registrar la falta mientras se define su
  justificación y deja la fórmula del porcentaje a definir según si el cálculo se basa en
  cantidad de clases o en minutos.
- El **DER v8** (§3, L118) establece cuatro estados de referencia: **Presente**, **Ausente**,
  **Justificado** e **Intercambio**. **Intercambio** indica que el alumno está en otro país
  participando de un intercambio cultural, cuenta como falta para el total y el porcentaje
  general de asistencia, y el cierre muestra por separado cuántas faltas corresponden a
  Intercambio (§3 L118; §7 L309). El catálogo admite estados adicionales y el cómputo de
  **Justificado** queda pendiente (§3 L118).

El **Estado del proyecto** (corte 2 de diciembre de 2026) repite ese pendiente como punto 2 de
retomada: «Definir cómo entran **Justificado** y otros estados de asistencia en el porcentaje».
El Diseño funcional (L141) deja además por acordar si el porcentaje se calcula por clases o por
minutos.

## Decision

El catálogo de asistencia se siembra con **seis estados**: **Presente**, **Ausente**,
**Llegada tarde**, **Ausente justificado**, **Ausente injustificado** e **Intercambio**.

Son los cinco estados iniciales del Diseño funcional (L140) más **Intercambio**, que el DER §3
(L118) define con cómputo propio. El **Justificado** del DER §3 corresponde a **Ausente
justificado** (Diseño funcional, L140).

Cómputo decidido:

| Estado | ¿Cuenta como falta? | Base |
|---|---|---|
| Presente | No | Nombre del estado (Diseño funcional L140); ver la nota de inferencia |
| Ausente | Sí | Estructura v9, L106: «El estado Ausente sirve para registrar la falta mientras se define su justificación» |
| Llegada tarde | TBD (owner: institución) | Diseño funcional L140-L141 |
| Ausente justificado | **No** | Decisión del usuario (2026-12-15); resuelve el pendiente del DER §3 L118 y del Estado del proyecto, punto 2 |
| Ausente injustificado | Sí | Decisión del usuario (2026-12-15) |
| Intercambio | Sí, con desglose en el cierre | DER §3 L118; §7 L309 |

> Inferred: **Presente** cuenta como asistencia y no como falta; ninguna fuente lo enuncia
> como regla porque el nombre del estado describe la presencia.

El catálogo es **extensible**: admite estados adicionales (DER §3 L118) que la institución
pueda configurar (Diseño funcional L140).

## Alternatives considered

| Option | Why not |
|---|---|
| Sembrar solo los cuatro estados de referencia del DER §3 | Pierde **Llegada tarde** y la distinción entre ausencia justificada e injustificada que describen el Diseño funcional (L140) y la Estructura v9. |
| Sembrar solo los cinco estados del Diseño funcional L140 | Pierde **Intercambio**, que el DER §3 (L118) define con cómputo de falta y desglose en el cierre. |

## Consequences

- **Good:** el catálogo cubre todos los estados que las fuentes nombran y admite estados nuevos; el cómputo de Ausente justificado queda resuelto sin tocar el DER.
- **Bad:** el cálculo del porcentaje general de asistencia queda incompleto mientras no se decida el cómputo de **Llegada tarde**; cada estado nuevo que agregue la institución necesita definir su cómputo (DER §3, L118).
- **Follow-ups:** modelar el catálogo como extensible; fijar el cómputo de Llegada tarde y la fórmula del porcentaje; desglosar Intercambio en los cierres (DER §7 L309).

## Open questions

- Cómputo de **Llegada tarde** (si cuenta como falta y cómo) y fórmula del porcentaje, por clases o por minutos (Diseño funcional L141): TBD (owner: institución).
- Cómputo de los estados adicionales que la institución agregue al catálogo (DER §3 L118): TBD (owner: institución).
