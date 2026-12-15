---
title: 0009 — Roles mínimos del piloto
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
verified: 954482d
status: draft
---

# 0009. Roles mínimos del piloto

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** módulo `auth`; guardas de rol de todas las pantallas; alcance del piloto

## Context

La **Estructura v9**
([Estructura_Organizativa_Confirmada.md](../../doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md))
define un administrador (L27), un preceptor (L43-L49), un jefe de preceptores (L51-L56),
dirección, vicedirección y secretaría (L39-L41), un jefe de área (L58-L60) y un equipo técnico
psicopedagógico (L62-L66). El **DER v8** exige además que el director, los vicedirectores,
Secretaría y la Jefatura de Preceptoría consulten los legajos académicos completos de su
institución, incluidos los ciclos cerrados (§1, L50), que el primer informe conceptual se edite
desde el perfil Jefatura de Preceptoría (§7, L279) y que el acceso se filtre por rol,
asignación docente, división de Preceptoría o área, con la matriz de permisos pendiente (§8,
L330).

El piloto se concentra en **Computación por división y ciclo lectivo** y su seguimiento de
convivencia se centra en las observaciones por alumno (DER, *Alcance del piloto*). En el
piloto, el equipo psicopedagógico recibe las derivaciones por correo institucional y las
alertas dentro de la plataforma quedan para una fase posterior (Estructura v9, L64-L66).

## Decision

Los roles del piloto son tres:

| Rol | Alcance en el piloto | Base |
|---|---|---|
| Docente | Libro de aula, asistencia de las clases que dicta, matriz de evaluación, ficha del alumno e informes de trayectoria. | DER §3, §4, §6, §7 |
| Preceptoría | Vincula materias con divisiones, asigna docentes por materia, curso y división de todos los turnos y registra matrículas; registra días sin clase; consulta la asistencia y la corrige dentro de la ventana autorizada; configura bloques horarios y bloques de contenido. | Estructura v9 L31-L33, L45-L48; DER §2, §3, §5; [ADR 0008](0008-preceptoria-attendance-correction-window.md), [ADR 0010](0010-master-data-entry-crud.md) |
| Administrador (super administrador, técnico-administrativo) | Se **siembra al arrancar el sistema**: inicia todo — da de alta usuarios, ciclos lectivos, turnos, ciclos formativos, cursos, divisiones, áreas y espacios curriculares — y accede a todo. No recibe datos académicos de alumnos (los datos de alumnos los carga Preceptoría). | Decisión del usuario (15/12/2026); Estructura v9, L27 |

Roles diferidos:

- **Jefatura de Preceptoría, Secretaría, Dirección y Vicedirección:** la consulta del legajo
  académico se entrega en la **etapa siguiente**. El DER §1 (L50) exige esa consulta; el
  piloto la difiere y se registra como **consecuencia aceptada**.
- **Jefe de área** y **Equipo técnico psicopedagógico:** etapa 2, con la convivencia extendida.
  En el piloto el equipo psicopedagógico interviene **solo por correo institucional**
  (Estructura v9, L64-L66).
- **Matriz de permisos configurable:** diferida. Los permisos del piloto se aplican con
  **guardas de rol en código** (DER §8, L330 deja pendiente detallar la matriz).

> Inferred: el Administrador del piloto es técnico-administrativo y su tarea termina cuando la
> estructura del ciclo lectivo queda disponible (Estructura v9, L27); no se le asignan datos
> académicos de alumnos.

## Alternatives considered

| Option | Why not |
|---|---|
| Implementar todos los roles de la Estructura v9 en el piloto | Suma pantallas y permisos de legajo, convivencia extendida y derivaciones internas que el piloto de Computación no cubre (DER, *Alcance del piloto*). |
| Matriz de permisos configurable desde el inicio | El DER §8 (L330) deja pendiente detallar la matriz; configurar permisos sobre una matriz indefinida multiplica el trabajo de autorización y de pruebas. |

## Consequences

- **Good:** el piloto se limita a tres roles y a las pantallas de Computación; las guardas de rol en código son pocas y explícitas; la matriz configurable puede esperar.
- **Bad (consecuencia aceptada):** la consulta del legajo académico que el DER §1 (L50) exige para Jefatura de Preceptoría, Secretaría, Dirección y Vicedirección **no existe en el piloto** y llega en la etapa siguiente.
- **Bad:** el **primer informe conceptual** tiene su edición asignada a Jefatura de Preceptoría (DER §7, L279), rol diferido; y la ventana de corrección de asistencia ([ADR 0008](0008-preceptoria-attendance-correction-window.md)) se otorga desde Jefatura de Preceptoría.
- **Bad:** no hay en el piloto jefe de área ni acceso del equipo psicopedagógico a fichas de alumnos (Estructura v9, L58-L66).
- **Follow-ups:** definir las guardas de rol de cada pantalla; definir quién edita el primer informe conceptual en el piloto; revisar la matriz de permisos al incorporar los roles de la etapa siguiente.

## Open questions

- Quién edita el primer informe conceptual en el piloto, sin el rol Jefatura de Preceptoría (DER §7, L279): TBD (owner: institución).
- Guardas de rol por pantalla y por registro (matriz de permisos, DER §8, L330): TBD (owner: institución — Preceptoría y Dirección).
- Acceso del docente y de Preceptoría a las observaciones de convivencia en el piloto, con jefe de área y jefatura diferidos (DER §8, L330): TBD (owner: institución).
