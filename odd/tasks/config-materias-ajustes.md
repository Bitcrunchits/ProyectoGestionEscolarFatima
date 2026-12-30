# Ajustes de Mis materias y Configuración de materias

Correcciones de la ronda de prueba: agrupación de Mis materias, encabezados sin área, y programa por división con importación opcional (revierte ADR 0011 → nuevo ADR).

## Specs

- S1: **Mis materias agrupada**: se muestra UNA entrada por materia asignada (p. ej. «Computación» una sola vez); al hacer clic se abre la lista/desplegable de sus cursos y divisiones (comisiones) para elegir a cuál entrar. El docente con la misma materia en 1.1 y 1.2 ve una materia y dos opciones adentro.
- S2: **Encabezados de Configuración de materias sin área**: el texto visible debe ser el contexto de lo que se edita — Materia + Curso y División destacados (p. ej. «Computación — Curso 1.º · División 1.1»). Quitar «Tecnología» (el área) del encabezado (es ruido que confunde).
- S3: **Programa por DIVISIÓN (no compartido por año)**: cada división tiene su propio programa anual para la materia+ciclo lectivo: crear en 1.1 NO espeja en 1.2. Nueva unicidad (materia_id, division_id, ciclo_lectivo_id). Revierte la decisión del ADR 0011 (registrar ADR 0012-bis o nuevo ADR que supera a 0011, con el porqué de este cambio del usuario).
- S4: **Importar programa**: si la división no tiene programa pero otra división del mismo año ya tiene uno, la pantalla de Configuración de materias ofrece un botón «Importar programa de <división origen>» que COPIA toda la estructura (bloques vinculados, unidades con letra/orden, temas con número/orden, saberes con nodal_minimo y sus vínculos a temas) al programa nuevo de esta división, con saberes nuevos (identificadores S000x nuevos, revision 1). El docente puede editar después todo lo importado (flexibilidad existente). Si no importa, crea un programa vacío (distinto) como hoy.
- S5: Todo lo demás (exigidos, seguimientos, catálogo de comisión, registros, trayectoria, cierres) sigue funcionando con el programa de la comisión (que ahora resuelve por división). Migración de datos: los programas existentes (materia+curso+ciclo) se asignan a la división de la primera comisión que use ese contexto o quedan con division_id nullable → aislamiento por división al usar; ver detalle de backfill en T1.

## Tasks

- T1: Modelo programa por división (migración 0008 + backfill) + contexto por división en programa/saberes/registros/curso. **Commit 437e0e7.**
- T2: Importación (GET importables + POST .../programa/importar copia transaccional con S000x nuevos) + ADR 0017 que supera al 0011. **Commit 437e0e7 + docs.**
- T3: Web: /materias agrupada (details/summary con comisiones), header sin área, botón Importar (destacado) + Crear vacío. **Commit 437e0e7.**
- T4: Verificación + commits. **Probes del worker en verde (import 1.1→1.2 con aislamiento probado por PATCH, 409/422/403, DTO divisionId, tercera división independiente). Decoys limpiados (div 4, comisiones 9/10, programas 6/7).**

## Log

- L1 (30/12/2026): Usuario (verbatim): "En configuracion de materias por curso hay que corregir lo siguiente: 1) pantalla de mis materias aparece repetido computacion, solo debe aparecer la materia computacion y al picar en link me puestra en desplegable los cursos o en listas que se abre. 2) aparece la palabra tecnologia en division no se de donde sale ese texto , deberia aparecer solo curso y division destacados. para que se veea bien que estoy editando. 3) al crear un programa en 1.1 lo espejo en 1.2 tal cual eso no deberia pasar si creo en 1.1 cuando entro a 1.2 me debe dar la opcion de importar el programa de 1.1 creado. sino hago otro program distinto."
- L2 (30/12/2026): Feature completa. ADR 0017 creado (supera al 0011) y data-model actualizado. Estado tras limpieza: comisiones 7 (Computación 1.1 div1) y 8 (1.2 div2) del docente 201; programa 5 solo en división 1 → al abrir 1.2 aparece «Importar programa de 1.1».
