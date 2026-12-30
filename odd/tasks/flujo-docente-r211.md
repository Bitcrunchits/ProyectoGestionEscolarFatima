# Flujo docente R2.1.1 — la fuente de verdad

Implementación del documento doc_source/Flujo_docenteR1-1-1.docx (Revisión 2.1.1): pantallas, Registros v2 con escala completa, y los cierres de informes. Las decisiones de esta sesión prevalecen donde difieren.

## Specs

- S1: **Saber ↔ temas (multi-vínculo)** — decisión confirmada: el saber pertenece al programa y se vincula a uno o más temas vía `tema_saber`, con UN único seguimiento por (matrícula, comisión_saber). Revierte la decisión anterior de saber por unidad (migración: saber.unidad_id deja de ser requerido; se conserva la tabla tema_saber).
- S2: **Escala de celda con catálogo editable**: valores NE (no entrega), B (bien=7), MB (muy bien=8/9), OP (óptimo=10), AUS, 7, 8, 9, 10, AP (aprobado), EXE (exceptuado), LIB (libre) — catálogo `valor_nota` sembrado + editable por Preceptoría (más los que la institución agregue).
- S3: **Saber prioritario** = renombre de «nodal mínimo» (columna existente; cambia terminología y UI). **Saber común** = cualquier no prioritario. El **docente** configura los saberes exigidos por corte de su comisión (`saber_requerido_corte`): regla de «En curso»: informe cualitativo → falta ≥1 exigido (común o prioritario); cierre con nota → falta ≥1 prioritario exigido.
- S4: **Registros v2**: columna con fecha + hora + unidades → temas (texto visible, no códigos) → saberes; botón «Agregar saber» que abre Configuración desde ahí; **celda con el catálogo S2**; chips por saber como hoy (nota nunca toca saberes); **filtro opcional de solo saberes NO acreditados por alumno** (recuperatorios: cada alumno ve solo lo que le falta); botones **Acreditar tema completo / Acreditación parcial** (acreditar por saber en bloque).
- S5: **Cierres**: instancias de corte configurables por Preceptoría (4 sembradas + crear la 5.ª «período complementario»; su planilla especial se diseña con el documento institucional). El docente: elige corte → configura saberes exigidos → **genera borrador para todo el curso** (fila por matrícula: valoración/nota + comentario autoarmado con los saberes pendientes exigidos + acceso al detalle; filas «Por revisar» si un exigido está Sin evaluar) → confirma → botón **«PASAR NOTAS A INFORMES DE PRECEPTORÍA»** (traslada al registro de Preceptoría, editable según permisos con auditoría). Preceptoría publica boletines en un paso posterior (fuera de esta feature).
- S6: **Pantallas 1-3 (R2.1.1)**: (a) Mis materias con header institucional: ciclo lectivo activo, fecha/hora, mini-calendario, aside de novedades, nombre del docente; (b) Curso: datos completos + nómina + **calendario semanal compacto** (días/horarios de esa división, día actual, próximo bloque) + Libro/Asistencia/Registros como botones; (c) **Libro de clase mensual**: calendario con cuadritos por día (lunes primero), clic en el día → abre la clase con esa fecha; clic derecho en un día → agenda evaluación (tema a evaluar) que crea la columna en Registros; solapas por mes y listado de clases por fecha/número.
- S7: Backlog registrado (no en esta feature): asistente AI inyección de programa desde PDF, importación Moodle/agente DOT, copiar programa de otro curso, deshabilitar tema/unidad (gris), ficha completa del alumno.

## Tasks

- T1: S1 migración 0004 + backfill. **Commit ccf5a92.**
- T2: valor_nota + prioritario. **Commit ccf5a92 (misma unidad). Exigidos por corte construidos en T4 con los cortes.**
- T3: Registros v2. **Commits 33d206c + 6fb1c11.**
- T4: Cierres. **Commits e1b2d66 + 80c91e5 (migración 0006: corte numero > 0; seed 4 cortes).**
- T5: Pantallas R2.1.1. **Commit web (header, calendarios, agenda de evaluaciones).**
- T6: Verificación + commits. **Baterías completas de cada worker en verde + spot checks del coordinador; todo pusheado.**

## Log

- L1 (29/12/2026): Usuario: «revisa este documento de flujos que es el core de la app... a partir de ahora este documento sera la fuente de verdad del flujo docente luego haremos lo mismo con roles y demas perfiles.» (docx adjuntado, commit 9e45be7).
- L2 (29/12/2026): Respuestas del usuario a las preguntas del 95%: saber a VARIOS TEMAS con un único seguimiento (revierte la decisión de unidad); escala de 12 valores editable por Preceptoría; «prioritario» = renombre de nodal mínimo, el DOCENTE exige por corte; 4 cortes + 5.º «complementario» configurable por Preceptoría con planilla especial diferida.
- L3 (30/12/2026): Feature COMPLETA según el documento fuente de verdad (R2.1.1). Decisiones de implementación registradas: tipo_informe del schema es conceptual/cuatrimenal/final (cualitativo=conceptual); propuesta neutra B/8 con el docente elevando (el doc no fija la regla de propuesta); informe_saber exige seguimiento (exigidos sin registro quedan Por revisar); regenerar pisa ediciones no confirmadas (intencional); novedades del aside sin backend (diferido); agenda de evaluaciones crea la columna con encabezado=temas y bloque requerido (interpretación reportada). Pendientes S7 (backlog): asistente AI PDF, importación Moodle/agente DOT, copiar programa de otro curso, deshabilitar tema/unidad, ficha completa del alumno; boletín PDF de Preceptoría (publicación) y planilla especial del período complementario.
