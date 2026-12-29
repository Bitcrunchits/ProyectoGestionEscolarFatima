# Registros: la planilla de evaluación (matriz)

La tercera pantalla del docente: planilla con filas (alumnos) y columnas (evaluaciones), notas y tags de saberes rojo/verde que alimentan el formulario final de trayectoria. DER §4.

## Specs

- S1: Columnas de evaluación por comisión (docente de la comisión): encabezado, fecha, **bloque del programa (CB1 — S2 de saberes-y-trayectoria: la evaluación se etiqueta al bloque del cuatrimestre)**, y **tags de saberes** (multi-selección del catálogo de la comisión → COLUMNA_SABER). Editable/eliminable (flexibilidad exigida).
- S2: La planilla (GET /comisiones/:id/registros): filas = matrículas vigentes de la división; columnas = evaluaciones; cada celda con **valor** (escala numérica 1-10, o 'ENC'/'Ausente') y **estado por saber taggeado**: Apropiado (verde) / Pendiente (rojo) / Sin evaluar (·).
- S3: **La nota NO toca los saberes automáticamente** (decisión del usuario "Siempre manual"): el docente marca cada tag a mano; la nota queda para el informe. Guardar una celda persiste el valor vigente por (matrícula, columna) + los estados por saber como **evidencias que actualizan el seguimiento vigente** (DER §4/§6: la valoración respaldada por evidencia alimenta la trayectoria — integración con la feature existente).
- S4: Web: tercera pestaña **Registros** en el curso — grilla estilo planilla: crear columna (con bloque + tags de saberes), celdas editables inline (nota + chips rojo/verde por saber), guardado por celda. Tag rojo = adeudado, verde = acreditado (colores exigidos por el usuario).
- S5: El formulario de trayectorias (ya existente) refleja en vivo lo marcado en la planilla — sin trabajo extra si S3 integra las evidencias.
- S6: Fuera de alcance (registrado): importación CSV/XLSX/ODS (DER §4 — feature propia), editor avanzado tipo Univer, recuperatorios como columna especial.

## Tasks

- T1: Backend matriz. **Commit ba32d52 (incluye migración 0003: columna_nota.fecha + programa_bloque_id).**
- T2: Web grilla con tags. **Commit 18c61cc.**
- T3: Verificación e2e + commits. **Probes a-h del worker: 422 bloque/saber/matrícula, 400 valor, 403 roles, revisión del valor anterior en psql, transición de seguimiento con historial, trayectoria actualizada EN VIVO (S5), CRUD columnas, flujos existentes intactos.**

## Log

- L1 (29/12/2026): Usuario (verbatim): "Perfil profesor tiene tres pantallas y falta la de registros en esa se abre un excel donde vamos generando los registros en una planilla de calculo con filas y columnas revisa docuemtnacion al respecto ya que de alli se genera las tags que seran los saberes adeudados y los acreditados del formulario final. porque en la columnas de evaluciones el docente coloca los saberes que se evaluan y si saca menos de 7 quedan adeudados o por alli acredita algunos de esa columna y otros quedan adeudados ya que acredita todo cuando el 8,9 o10. entonces se debe poder colocar tags en esa planilla con colores rojo para saber adeudado y verdes para los que acredito."
- L2 (29/12/2026): Decisión del usuario a la pregunta de la nota: **"Siempre manual"** — la nota nunca cambia los estados de los saberes; el docente marca rojo/verde a mano (deriva del DER §4: valoración por saber separada de la calificación).
- L3 (29/12/2026): Feature completa. Notas del worker: identificador de columna E000x global con unicidad por comisión (carrera extrema improbable); resolución por celda vía evidencia origen registro_nota tomando la marca más reciente; refactor aplicarTransicion reutilizado por seguimiento directo y guardado de celda (re-probeado con shape idéntica). Datos de prueba: columnas E0001-E0003, registros con revisión del valor anterior, evidencias, clase 12.
