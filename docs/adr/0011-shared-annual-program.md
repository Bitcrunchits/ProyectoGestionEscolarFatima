---
title: 0011 — Programa anual compartido por materia y año
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md
  - doc_source/00_LEER_PRIMERO.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# 0011. Programa anual compartido por materia y año

- **Status:** accepted — **SUPERADO** por [ADR 0017](0017-programa-por-division-importacion.md) (2026-12-30): el programa vuelve a ser por división, con importación opcional entre divisiones del mismo año. Esta decisión se conserva como historia.
- **Date:** 2026-12-15
- **Deciders:** usuario (desviación aprobada por el usuario, segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** módulos `programa` / `saberes`; entidades `PROGRAMA_ANUAL`, `PROGRAMA_BLOQUE`, `PROPUESTA_SABER` y `AVANCE_TEMA`; pantalla **Configuración de materias**

## Context

El **DER v8** (§5, L156) dice: «Cada materia tiene un programa propio para cada división y
ciclo lectivo. El avance y las clases se consultan por comisión.» El **Estado del proyecto**
(2 de diciembre de 2026) describe en el mismo sentido un programa propio por materia, división
y ciclo lectivo en la pantalla **Configuración de materias**.

La **Estructura v9**
([Estructura_Organizativa_Confirmada.md](../../doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md))
describe otra cosa en *Programa compartido y avance por división* (L74-L78): «Las comisiones
de una materia del mismo año de cursado pueden compartir un programa anual. En Computación de
1.º, el programa se carga una vez y se vincula a las divisiones `1.1`, `1.2` y `1.3`»;
cada división tiene sus propias casillas para marcar las unidades y los temas ya trabajados.
El **Diseño funcional** lo repite en L128 («Las divisiones 1.1, 1.2 y 1.3 pueden compartir el
programa anual de Computación de 1.º. Cada grupo registra su propio avance por unidad y tema»)
y en L139.

El mapa de fuentes ([00_LEER_PRIMERO.md](../../doc_source/00_LEER_PRIMERO.md)) manda usar el DER
v8 y revisar el historial cuando un documento anterior describe otra regla. Aquí la institución
**aprobó explícitamente la desviación** en la segunda ronda de decisiones (2026-12-15): el
programa es compartido.

## Decision

El **programa anual es compartido por materia + año de cursado** dentro del ciclo lectivo y se
vincula a las divisiones de ese año (por ejemplo Computación de 1.º → 1.1, 1.2, 1.3). Cada
división tiene sus propias casillas para marcar las unidades y los temas trabajados, y el
avance se registra por división y comisión.

Esta decisión **supera** la frase del DER v8 §5 (L156) «Cada materia tiene un programa propio
para cada división y ciclo lectivo». **El DER no se edita:** la superación queda registrada en
este ADR.

## Alternatives considered

| Option | Why not |
|---|---|
| Programa por división (DER v8 §5 literal) más un ayudante de clonado | Mantiene una copia por división; las copias divergen con el año y la institución pidió cargar el programa una vez (Estructura v9, L76). |
| Programa por división con grupos sincronizados | Conserva N copias y agrega un mecanismo de sincronización entre ellas; pierde frente a un único programa compartido con casillas por división. |

## Consequences

- **Good:** el programa se carga una vez por materia y año; las divisiones comparten unidades, temas y saberes del catálogo; el avance por división conserva el detalle de cada grupo.
- **Bad:** el esquema se aparta del DER v8 §5; durante el año la divergencia entre divisiones queda limitada al modelo de casillas y avance, así que una unidad o tema agregado al programa compartido se ve en todas las divisiones vinculadas.
- **Follow-ups (esquema a modelar):** `PROGRAMA_ANUAL` a nivel materia + año, sin división; una relación programa ↔ división para la activación y las marcas por división; el avance por comisión (DER §6, `AVANCE_TEMA`); `PROGRAMA_BLOQUE` colgando del programa compartido (hoy el DER §5, L173, lo vincula al «programa de una materia y división»); la importación del programa inicial (DER §5, L156) crea el programa compartido.

> Inferred: `PROPUESTA_SABER`, que el DER §5 (L167) declara «pertenece al programa de la
> división», pasa a pertenecer al programa compartido de materia + año; y una unidad o tema
> agregado al programa compartido durante el año queda visible en todas las divisiones
> vinculadas, porque la divergencia por división solo alcanza a las casillas de avance.

## Open questions

- Ninguna nueva. Queda pendiente el modelado del esquema compartido (ver *Follow-ups*).
