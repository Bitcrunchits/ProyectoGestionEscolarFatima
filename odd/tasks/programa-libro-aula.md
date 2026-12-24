# Programa y libro de aula completo

Catálogo de programa (bloques/unidades/temas) configurado por Preceptoría y su vínculo con el libro de aula. DER §3 y §5; ADR 0011 (programa anual compartido por materia+año).

## Specs

- S1: CRUD de bloques de contenidos (Preceptoría/Admin, DER §5): nombre, código (CO1, CO2...), ciclo_lectivo, ciclo_formativo (texto del catálogo del DER: p. ej. "basico"/"orientado" — verificar cómo lo modela el schema), cuatrimestre. Varios bloques por cuatrimestre permitidos.
- S2 (corregido L3): Programa anual por materia+año (ADR 0011): **lo crea/edita el DOCENTE de la materia** (Configuración de materias es del profesor, DER §5: 'se importa o se crea la proyección del programa desde Configuración de materias'). Validación de propiedad: el docente debe tener asignación vigente en esa materia (vía comisión del curso/ciclo); ADMIN también puede; **Preceptoría NO**. PROGRAMA_BLOQUE vincula bloques (creados por Preceptoría) al programa; unidades y temas del programa: docente dueño. Jerarquía bloque→unidad→tema validada en base.
- S3: La clase se vincula al programa (DER §3): crear clase exige programaBloqueId + unidadId; la API valida que el bloque pertenezca al programa de la materia+año de la comisión (invariante 8 base), que la unidad pertenezca a ese programa_bloque, y que cada tema (opcional, etiquetas) pertenezca a la unidad. Clase existente puede completarse (PATCH) porque el DER admite borrador ("la selección se puede completar más tarde").
- S4: GET de catálogo para la web del docente: GET /api/v1/comisiones/:id/programa — bloques habilitados (código+nombre+cuatrimestre) con sus unidades y temas, para los selects dependientes del libro de aula.
- S5: Web "Abrir clase" v2: selects dependientes Bloque → Unidad → Temas (multi-etiqueta); bloque y unidad obligatorios; el listado de clases muestra bloque/unidad (columna del DER: Fecha → Clase → Duración → Bloque → Unidad → Temas → Actividad → Firma).
- S6 (corregido L3): DOS pantallas separadas. Preceptoría: solo **bloques de contenidos** (código CB1/CO1, nombre, ciclo lectivo, ciclo formativo, cuatrimestre — DER §5 'Bloques configurados por Preceptoría'), con etiquetas claras: Ciclo lectivo = año, Cuatrimestre = 1.º/2.º (no mezclar años bajo 'cuatrimestre'). Docente: **Configuración de materias** — inserta el programa proyectado de SU materia (crear programa materia+año, adjuntar bloques, unidades, temas). "Configuración de materias" completa (jerarquías opcionales, nodales, propuestas) queda para la feature de saberes.
- S7: Fuera de este alcance (registrado): saberes, nodal mínimo, propuestas de saber, seguimiento/acreditación (feature "saberes y trayectoria"); comparación programa ejecutado (DER §5 final).
- S8 (nuevo L3): Ciclo lectivo lo crea Secretaría (decisión del usuario; en el piloto lo hace el ADMIN a nombre de Secretaría, rol diferido por ADR 0009). Solo UN ciclo 'abierto' a la vez (409 si ya hay uno). Las pantallas heredan el ciclo activo por defecto: formularios de Preceptoría y docente preseleccionan el ciclo abierto y las listas filtran por él salvo elección explícita.

## Tasks

- T1: S1, S2 — catálogo programa. **Commit 188a21a.**
- T2: S3, S4 — vínculo clase↔programa. **Commit 462bb40.**
- T3: S5 — web libro de aula v2. **Commit 89a416b.**
- T4: S6 — web configuración Preceptoría. **Commit 89a416b (misma unidad web).**
- T5: Verificación e2e + commits. **Verificado: probes a-i del worker (409 unicidades, 422 bloque ajeno al programa, 422 temas de otra unidad, 403 docente ajeno, PATCH draft) + gap de temas cerrado inline por el coordinador (lista y detalle incluyen temas con query batch; probes observados en clase 2 y 8) + typechecks 0.**

## Log

- L1 (24/12/2026): Usuario: "igual faltan cosas como si pertenece a ciclo basico que es CO1 o CO2 eso se carga desde preceptoria faltan campos obligatorios" — pedido de los campos del programa en el libro de aula; era el scope diferido registrado en mis-materias-asistencia S7.
- L2 (24/12/2026): Feature completa. Gap reportado por el worker (temas ausentes en lista/detalle de clase) cerrado inline con temasDeClases (una query por lote, sin N+1) y verificado. Catálogo de prueba en DB: bloques CO1/CO2/CO3, programa 1 (Computación 1.º 2028) con unidades A/B y temas, clases 7-8 vinculadas; clase 2 completada vía PATCH. Nota: unidad sin letra muestra solo nombre; jerarquías letra/número persistidas para la feature de acreditación (DER §6). Fuera de scope (registrado S7): saberes, nodal mínimo, propuestas, seguimiento — feature 'saberes y trayectoria'.

- L3 (24/12/2026): Usuario (verbatim): "configuracion de materias es del profesor, el preceptor solo crea los bloques CB1 ciclo basico primer cuatrimestre, no se entiende la parte don dice bloque, luego en cuatrimestre aparecen años, eso no va, ciclo lectivo lo crea secretaria y luego desde alli heredan ese dato y todo lo quese haga es ese ciclo lectivo preceptoria y configuracion de materias de profesores que eso es de ellos no de preceptoria en configuracion de materias el profesor va insertar los programas proyectados, leete bien la documentacion que esta alli". Revisión contra DER §5: confirma — bloques=Preceptoría; programa proyectado=docente desde Configuración de materias; corregir labels (cuatrimestre≠año) y herencia del ciclo lectivo activo. S2/S6 reescritos, S8 agregado, T6-T8 abiertos.
- L4 (24/12/2026): Corrección completa y commiteada. Nota del worker: la DB tenía DOS ciclos abiertos (legado pre-S8); bajo la nueva invariante se cerró el ciclo 1 (2027) y el activo es el 2 (2028). /programas/$id quedó huérfana de links (candidata a eliminar). Pendiente del usuario reportado y resuelto: 'en apidocs no se ve' — era el servidor demo corriendo código viejo durante la corrección; verificado que el OpenAPI embebido en /docs incluye ciclo-activo, bloques-contenido, programas, clases, estados-asistencia, me/materias.
