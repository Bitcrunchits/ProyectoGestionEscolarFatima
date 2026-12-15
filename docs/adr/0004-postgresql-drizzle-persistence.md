---
title: 0004 — PostgreSQL y Drizzle como persistencia
owner: TBD
sources:
  - TBD
verified: TBD (greenfield, no git history yet)
status: draft
---

# 0004. PostgreSQL y Drizzle como persistencia

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (decisión explícita de arquitectura); equipo todavía no constituido
- **Affects:** contenedor de base de datos; módulos `legajo`, `asistencia`, `evaluación`, `programa`/`saberes`, `convivencia`, `informes`

## Context

El DER *Persistencia propuesta para el piloto* ya propone **PostgreSQL** como base
principal, con **JSONB** para la vista previa de un programa importado y los archivos
originales en almacenamiento de archivos referenciados desde PostgreSQL; la confirmación
de una importación se registra en una transacción y una importación fallida queda
disponible para revisión sin reemplazar el programa vigente.

Además, las reglas del DER son relacionales por naturaleza:

- un valor vigente por **matrícula + columna de nota** y una asistencia por **matrícula + clase** (§1);
- validación cruzada **división ↔ institución ↔ ciclo lectivo** para matrículas y registros, incluidos los importados de Moodle (§1);
- cada corrección de una nota conserva una revisión del dato anterior (§4);
- un único estado de seguimiento por **matrícula + saber de la comisión** (§6 y §7);
- un informe por **matrícula + comisión + corte** (§7).

## Decision

PostgreSQL es la **única fuente de verdad** relacional. El acceso se hace con
**Drizzle ORM** y **migraciones versionadas** en el repositorio.

**JSONB se usa solo para staging de importación**: vistas previas crudas y mapeos de
columnas de archivos CSV, XLSX y ODS antes de confirmarse. Los datos confirmados
(programas, bloques, unidades, temas, saberes, matrículas, clases, asistencia, notas e
informes) viven en tablas relacionales con sus restricciones.

## Alternatives considered

| Option | Why not |
|---|---|
| MongoDB como base principal | El dominio es inherentemente relacional: unicidad por matrícula + columna de nota y por matrícula + clase, validaciones cruzadas división ↔ ciclo lectivo ↔ institución e historial de revisiones. (El propio DER deja a MongoDB solo como alternativa a evaluar si surgiera un repositorio documental independiente.) |
| PostgreSQL + MongoDB (híbrido) | Costo operativo extra sin necesidad actual: el único uso documental identificado (staging de importaciones) lo cubre JSONB dentro de la misma base y la misma transacción. |
| Prisma | Drizzle es SQL-first y afín al runtime Bun; el usuario eligió Drizzle. |

## Consequences

- **Good:** las invariantes quedan garantizadas por restricciones y transacciones de la base; el staging JSONB permite revisar archivos de estructura variable y confirmar en una transacción; las migraciones versionadas quedan en el repo junto al código; un solo motor que operar.
- **Bad:** el esquema relacional evoluciona con migraciones y requiere disciplina; el staging JSONB no tiene forma fija, así que su validación, limpieza y retención deben definirse; escalar a multi-institución más adelante toca el esquema y las consultas ([ADR 0005](0005-single-institution-scope.md)).
- **Follow-ups:** definir el esquema inicial y las restricciones únicas (matrícula + columna de nota, matrícula + clase, matrícula + saber de la comisión, matrícula + comisión + corte); definir la política de retención de lotes de importación en JSONB; decidir cómo se guardan los archivos originales (backend TBD).

## Open questions

- Retención y limpieza de las vistas previas en JSONB: TBD (owner: equipo de backend).
- Backend de almacenamiento de archivos para los originales importados: TBD (owner: infraestructura).
- **Resuelto** en fases por [ADR 0012](0012-reports-output-phases.md): el modelo de planilla de cierre (pregunta registrada en [c4-context](../architecture/c4-context.md) y en [docs/README.md](../README.md), no en este ADR) tiene salida en tres fases —pantalla imprimible, XLSX de cierre y PDF en servidor— y el modelo de la institución sigue TBD (owner: institución / usuario).
