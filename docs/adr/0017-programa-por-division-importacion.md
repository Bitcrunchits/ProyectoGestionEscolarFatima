---
title: 0017 — Programa anual por división con importación opcional
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/Flujo_docenteR1-1-1.docx
verified: 437e0e7
status: draft
---

# 0017. Programa anual por división con importación opcional

- **Status:** accepted — **supersede** a [ADR 0011](0011-shared-annual-program.md).
- **Date:** 2026-12-30

## Context

El ADR 0011 había adoptado el programa anual compartido por materia y año (una definición para 1.1, 1.2 y 1.3 del mismo curso, con casillas por división). En la ronda de prueba del docente (30/12/2026) el usuario detectó que al crear el programa en 1.1, este «se espeja» automáticamente en 1.2 sin acción del docente — comportamiento confuso para lo que la institución piensa como «el programa de mi división». Su pedido textual: *«al crear un programa en 1.1 lo espejo en 1.2 tal cual eso no deberia pasar si creo en 1.1 cuando entro a 1.2 me debe dar la opcion de importar el programa de 1.1 creado. sino hago otro program distinto.»*

## Decision

- El **programa anual pertenece a una DIVISIÓN** para cada materia y ciclo lectivo (unicidad materia + división + ciclo lectivo). Volver a la literalidad del DER: «cada materia tiene un programa propio para cada división y ciclo lectivo».
- Crear un programa en una división **no afecta** a las demás.
- Si una división no tiene programa y otra división del **mismo año y ciclo** (hermana) ya tiene uno, la pantalla ofrece **Importar programa de \<división\>**: copia la estructura completa (bloques vinculados, unidades, temas, saberes con sus vínculos y marcas de prioritario) generando **saberes nuevos con identificadores S000x propios**, revision 1. La importación es una sola vez (si la división ya tiene programa → 409); después cada división edita libremente.
- Alternativa al importar: **crear programa vacío**.
- Aislamiento probado: editar una unidad en 1.2 no cambia la de 1.1.

## Consequences

- **Good:** el docente solo ve lo de su división; importar sirve para no re-tipear el paralelo; la institución recupera su semántica de «programa propio por división».
- **Bad:** las ediciones paralelas entre divisiones ya no se sincronizan (cada una mantiene su copia); se retiran las casillas por división (quedan sin uso en el piloto).
- **Migration:** `programa_anual.division_id` con backfill a la primera división con actividad; unique materia+división+ciclo. `curso_id` se conserva denominado y derivado de la división.
- **Follow-ups:** los pares `programa_division`/`casilla_*` quedan sin uso en el piloto.
