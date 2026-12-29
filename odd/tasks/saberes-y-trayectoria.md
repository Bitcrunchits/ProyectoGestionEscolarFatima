# Saberes y trayectoria

Catálogo de saberes por unidad, seguimiento por alumno y el formulario de trayectorias. DER §4, §6, §7 con las decisiones de la sesión.

## Specs

- S1: Saberes cuelgan de la UNIDAD (decisión del usuario, desvía del DER v9 §5 que los vincula vía TEMA_SABER): el docente los crea desde Configuración de materias (dentro de cada unidad del programa), con texto, marca opcional de **nodal mínimo** e **identificador estable** único (reutilizable en importaciones y pantallas). Los TEMAS quedan solo como etiquetas del libro de aula (sin vínculo con saberes).
- S2: Evaluaciones (columnas de la matriz, feature siguiente) se vinculan al **bloque** (CB1) del cuatrimestre en que se toman (decisión del usuario).
- S3: Formulario de trayectorias: **siempre acumulado** — muestra todos los saberes con su estado vigente, agrupados **por bloque → unidad** (así se ve de qué cuatrimestre es cada deuda, DER §7 "por código y nombre de bloque").
- S4: **Adeudados = todos los pendientes** (decisión del usuario; supera la redacción del DER que toma los nodales mínimos como referencia): Pendiente y Sin evaluar cuentan como adeudados; la marca de nodal mínimo sigue visible para distinguirlos.
- S5: Seguimiento por alumno: un único estado vigente por (matrícula, comisión_saber) — Apropiado/Pendiente/Sin evaluar — con evidencias fechadas y recuperatorios que actualizan el vigente dejando historial (DER §6).
- S6: Propuestas de saber (DER §5): desde el libro/Registros → revisión en Configuración de materias → alta o vínculo con saber existente.
- S7 (L2): Todo lo creado bajo S1-S4 es EDITABLE (flexibilidad exigida por el usuario): PATCH de saberes (texto, nodal, unidad destino) conservando el identificador estable (DER §5); las evaluaciones pueden re-etiquetarse de bloque; la agrupación del formulario se adapta al estado actual del catálogo. La tabla tema_saber queda intacta (sin uso) para un eventual re-vínculo futuro.

## Tasks

- T1: Catálogo de saberes. **Commit 7741a28.**
- T2: Seguimiento + vista trayectoria. **Commit 7741a28 (misma unidad backend).**
- T3: Propuestas de saber. **Commit backend (propuestas+migracion 0002).**
- T4: Web saberes + vista trayectoria + panel seguimiento. **Commit web (misma ronda).**
- T5: Verificación e2e + commits. **Verificado: probes a-f worker (propuestas 201/409/422, resolver crear/vincular, catálogo auto-reprovisionado en vivo, trayectoria con resumen) + flujos existentes re-probados sin cambios.**

## Log

- L1 (24/12/2026): Decisiones del usuario (verbatim, respuestas a las preguntas del 95%): saberes "directos a la unidad" (elegidos sobre "dentro de cada tema" del DER); evaluaciones "Sí, al bloque (CB1)"; adeudados "Todos los pendientes"; cortes "Siempre acumulado". Contexto del usuario sobre CB1: "estamos creando los CB1 que corresponde a ciclo basico primer cuatrimestre y que sera visto y seleccionado por los docentes cuando generen el libro de aula es decir que son contenidos que se estan desarrollando y que estamos en primer cuatrimestre asi mismo las pruebas o evaluciones que se tomen. luego este CO1 servira para hacer el formulario de trayectorias de alumnos y nos indicara que saberes de que cuatrimestre tiene adeudados."
- NOTA de arquitecto: la decisión "saberes a la unidad" desvía del DER v9 §5 (TEMA_SABER) — cuando el DER pase a v10 se refleja; TEMA_SABER queda sin uso en el piloto.
- L2 (24/12/2026): Usuario (verbatim): "igual que 1,2,3y 4sean flexibles en la edicion." — todo editable; agregado S7.
- L3 (29/12/2026): Feature completa y commiteada. Notas del worker: propuesta resuelta 'crear' amplía el catálogo de la comisión en vivo (comision_saber auto-reprovisionado); solo propuestas pendientes se resuelven (409). Vista web de propuestas (revisar desde Configuración) queda para la feature de matriz/diseño. Ajustes pedidos por el usuario en camino: pasada de diseño/styling del front (issue #1 tooltips incluido) y revisión de flujos backend con sus observaciones.
