---
title: 0012 — Salida de informes y planillas de cierre en tres fases
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# 0012. Salida de informes y planillas de cierre en tres fases

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** módulo `informes`; contenedor `apps/api`; pantalla **Informes**; exportación de archivos

## Context

El **DER v8** (§7, L305) cierra la descripción de las planillas de cierre con una condición:
«La presentación final se ajustará al modelo de planilla de la institución.» El **Estado del
proyecto** deja ese modelo como punto 3 de retomada: «Revisar el modelo de planilla de cierre
cuando lo comparta el usuario y mapear sus columnas al DER, incluido el resumen de asistencia
por docente y cuatrimestre.»

Los informes que hay que entregar son los cuatro informes de trayectoria (DER §7, L275-L281) y
las planillas de cierre, que incluyen —al final de los cierres del primer y segundo
cuatrimestre— por docente y comisión: cantidad de clases dadas, cantidad de asistencias,
porcentaje de asistencia de cada alumno, total de faltas y desglose de **Intercambio** (DER §7,
L309).

El **Diseño funcional** (extracción de texto `/tmp/diseno_funcional.txt`) ya describe la
mecánica de exportación (L96-L101): CSV con **UTF-8** y separador coma o punto y coma (L97);
XLSX con números, fórmulas compatibles, listas, formatos y **protección de edición**, con los
valores calculados por el backend (L99); alcance de descarga por columnas visibles o todas las
autorizadas, y **aviso** cuando faltan columnas de las que depende una fórmula (L101). El
Diseño proponía generar los archivos con Python (L90, L97-L99), mientras la API elegida es
NestJS sobre Bun ([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)).

## Decision

Los cuatro informes de trayectoria y las planillas de cierre cuatrimestrales se entregan en
**tres fases**:

1. **Pantalla imprimible con CSS de impresión.** Los informes y las planillas se ven en
   pantalla y el navegador genera el PDF.
2. **Exportación XLSX de las planillas de cierre**: asistencia por docente y comisión con
   clases dadas, asistencias, porcentaje, total de faltas y desglose de Intercambio (DER §7,
   L309), con la mecánica del Diseño funcional L96-L101 (UTF-8, aviso de fórmulas y protección
   de edición).
3. **Generación de PDF en el servidor**, una vez validado el modelo de planilla de la
   institución.

Esta decisión resuelve la pregunta abierta sobre la salida de informes; el modelo de planilla
de la institución queda pendiente (Estado del proyecto, punto 3).

> Inferred: el Diseño funcional proponía generar los archivos con Python (L90, L97-L99); con
> la API en NestJS sobre Bun ([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)) la
> exportación XLSX se resuelve en `apps/api` y la librería queda como pregunta abierta.

## Alternatives considered

| Option | Why not |
|---|---|
| Generar el PDF en el servidor desde la fase 1 | El modelo de planilla de la institución todavía no está definido (DER §7, L305; Estado del proyecto, punto 3): se congelaría una presentación antes de conocerla. |

## Consequences

- **Good:** hay una salida utilizable sin esperar el modelo de planilla; el XLSX de cierre permite trabajar la planilla en la institución; el PDF en servidor se difiere hasta validar el modelo.
- **Bad:** tres fases con trabajo repetido sobre la presentación; la fase 1 depende del CSS de impresión del navegador; la fase 2 debe reproducir la mecánica de fórmulas, aviso y protección de edición del Diseño funcional (L96-L101).
- **Follow-ups:** elegir la librería XLSX de la API; mapear las columnas de la planilla de la institución cuando el usuario la comparta (Estado del proyecto, punto 3).

## Open questions

- Modelo de planilla de cierre de la institución (el usuario la compartirá) y mapeo de sus columnas al DER, incluido el resumen de asistencia por docente y cuatrimestre: TBD (owner: institución / usuario); Estado del proyecto, punto 3.
- Librería de generación XLSX en la API (Bun) y generador de PDF en servidor para la fase 3: TBD (owner: equipo de backend).
