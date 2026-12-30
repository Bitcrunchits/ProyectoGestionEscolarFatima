# Versionado de informes y envío sin exigidos

Trazabilidad del informe (borrador → ediciones → envío) y regla de privacidad de los exigidos.

## Specs

- S1: Cada generación de borrador y cada edición del docente crea una **versión guardada** del informe (tabla `informe_version`: informe_id, nro, origen 'borrador'|'edicion'|'envio', autor, fecha, valoracion, comentarios). Trazabilidad automática, sin botón "guardar" manual.
- S2: Al **pasar a Preceptoría** se guarda la **versión de envío** por fila (origen 'envio', autor = docente, fecha = fecha_cierre).
- S3: **Privacidad de los exigidos**: la vista de Preceptoría (GET /preceptoria/cierres y su detalle) NO incluye los saberes exigidos ni sus estados — solo valoración y comentario. Los exigidos con sus chips quedan **exclusivos del docente de la comisión** (y ADMIN). Verificar y despojar cualquier filtración actual.
- S4: El docente puede ver el **historial de versiones** por informe (GET /informes/:id/versiones — docente de la comisión/ADMIN; muestra fecha, autor, origen, valoración, comentario).
- S5: Web: en la sección Cierres, un acceso "Historial" por fila (o por corte) que lista las versiones.

## Tasks

- T1: Migración 0007 + versionado + privacidad. **Commit 73421e3.**
- T2: Web historial. **Commit 73421e3 (misma unidad).**
- T3: Verificación + commits. **Trail observado 1..7 (borrador→ediciones→envío→edición Preceptoría), 403 a Preceptoría/docente ajeno, registry sin exigidos confirmado, y cierre inline de la vía alternativa: GET cortes/borrador ahora docente-only (403 Preceptoría, verificado).**

## Log

- L1 (30/12/2026): Usuario (verbatim): "bien, ahora debemos guardar un borrador generado en el perfil de docente asi tengo trazabilidad del informe generado y editado. luego cuando envie a preceptoria vuelvo a guardar el enviado pero se envia sin las columnas de los exigidos que solo es para seguimiento del docente solamente los demas no deben acceder a esta información."
- L2 (30/12/2026): Feature completa. Decisiones: las correcciones de Preceptoría también generan versión 'edición' con su autor (trazabilidad completa); ADMIN mantiene acceso; la regla de privacidad se extendió a los endpoints de comisión que exponían exigidos (cortes/borrador — cierre inline del riesgo reportado por el worker).
