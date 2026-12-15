---
title: 0010 — Carga de datos maestros por pantallas CRUD administrativas
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# 0010. Carga de datos maestros por pantallas CRUD administrativas

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** módulos `legajo` / `académico`, `asistencia` y `programa` / `saberes`; pantallas de administración

## Context

Las fuentes asignan la carga de datos maestros a personas concretas, en pantalla:

- El **administrador** crea el ciclo lectivo, los turnos, los ciclos formativos, los cursos y
  las divisiones, y configura el catálogo de áreas y espacios curriculares (Estructura v9,
  L27).
- **Preceptoría** vincula los espacios curriculares con las divisiones en las que se dictan,
  asigna a cada profesor a la materia, el curso y la división en los que da clases en todos
  los turnos (Estructura v9, L31-L32; DER §2, L67) y asigna a cada alumno al curso y la
  división en los que cursa (Estructura v9, L33; DER §2, L67).
- **Preceptoría da de alta al alumno que todavía no tiene matrícula** (Diseño funcional,
  extracción de texto `/tmp/diseno_funcional.txt`, L75).
- **Preceptoría** configura la grilla semanal de cada curso y división: días, horas de inicio y
  duración en minutos de cada bloque (Diseño funcional, L107; L109).
- **Preceptoría y los roles superiores autorizados** crean los bloques de contenido (DER §5,
  L171).

Las importaciones que el DER define son para **notas** (CSV, XLSX y ODS, §4 L122-L124) y para
el **programa inicial** (§5, L156). La carga inicial de datos maestros quedó como pregunta
abierta.

## Decision

Los datos maestros entran por **pantallas CRUD administrativas**, con estos responsables:

| Dato maestro | Quién lo carga en el piloto | Base |
|---|---|---|
| Ciclo lectivo, turnos, ciclos formativos, cursos, divisiones, áreas y espacios curriculares | Administrador | Estructura v9, L27 |
| Vínculo materia ↔ división; asignación docente por materia, curso y división (todos los turnos) | Preceptoría | Estructura v9, L31-L32; DER §2, L67 |
| Matrícula del alumno, incluido el alta de un alumno que todavía no tiene matrícula | Preceptoría | Estructura v9, L33; DER §2, L67; Diseño funcional L75 |
| Bloques horarios y asignación horaria por división | Preceptoría | Diseño funcional L107, L109 |
| Bloques de contenido | Preceptoría y roles superiores autorizados | DER §5, L171 |

**No hay flujo de importación CSV, ni seed, ni carga masiva para datos maestros en el piloto.**
Las importaciones de archivo quedan limitadas a las **notas** (DER §4, L122-L124) y al
**programa** (DER §5, L156).

> Inferred: la fila única de `INSTITUCION` ([ADR 0005](0005-single-institution-scope.md)) no es
> un dato maestro que carga un usuario; su mecanismo de siembra sigue siendo la pregunta
> abierta de ese ADR.

## Alternatives considered

| Option | Why not |
|---|---|
| Importación CSV o planilla de datos maestros | No hay archivo de origen definido para la estructura del ciclo lectivo; la Estructura v9 (L27, L31-L33) asigna la carga a Administrador y Preceptoría en pantalla. |
| Seed con la estructura inicial | Los turnos, ciclos formativos, cursos, divisiones y materias los define la institución en cada ciclo lectivo (Estructura v9, L27); un seed fijo no acompaña ese cambio. |

## Consequences

- **Good:** la carga sigue a los responsables que las fuentes nombran; no hay archivos intermedios ni mapeos de columnas para datos maestros; queda una sola vía de validación, los formularios.
- **Bad:** el alta del ciclo lectivo es manual; hacen falta pantallas CRUD para cada nivel de la jerarquía (ciclo lectivo → turno → ciclo formativo → curso → división) y para las asignaciones y los bloques horarios; la institución repite la carga cada año.
- **Follow-ups:** diseñar las pantallas CRUD de estructura, asignaciones, matrículas y bloques horarios; definir las validaciones de cruces de horario al guardar la asignación horaria (Diseño funcional L109).

## Open questions

- Ninguna nueva; sigue abierta la siembra de la fila única de `INSTITUCION` en [ADR 0005](0005-single-institution-scope.md).
