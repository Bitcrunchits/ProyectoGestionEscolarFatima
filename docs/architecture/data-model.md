---
title: Modelo de datos consolidado — piloto de Computación
owner: TBD
sources:
  - DER_Computacion.md
  - docs/adr/0004-postgresql-drizzle-persistence.md
  - docs/adr/0007-attendance-states-seed.md
  - docs/adr/0008-preceptoria-attendance-correction-window.md
  - docs/adr/0009-pilot-minimal-roles.md
  - docs/adr/0010-master-data-entry-crud.md
  - docs/adr/0011-shared-annual-program.md
  - docs/adr/0017-programa-por-division-importacion.md
verified: bfbd1fe
status: draft
---

# Modelo de datos consolidado — piloto de Computación

## Cómo leer este documento

Este documento es la traducción de diseño del **DER versión 9** a la forma que tendrá el schema físico. El DER sigue siendo la fuente normativa de las reglas; acá se consolidan sus once diagramas y su prosa en una sola referencia, con las adaptaciones que ya fijaron los ADR. Cuando se escriba el schema Drizzle en `apps/api`, ese schema pasa a ser la fuente de verdad generada y este documento quedará como su explicación de diseño (pendiente completar el enlace).

Todo campo derivado de la prosa del DER y no listado explícitamente en él se marca `> Inferred:`.

## Convenciones propuestas

- Nombres de tablas y columnas en `snake_case`; columnas de clave foránea `<tabla_singular>_id`. `> Inferred:`
- PK entera `identity` para las tablas internas; identificador externo estable **solo** donde el DER lo exige (el saber tiene «un identificador estable para reutilizarlo en las pantallas y en las importaciones», DER §5). `> Inferred:`
- Toda tabla lleva `created_at` y `updated_at` (no se repiten en los diccionarios de abajo). `> Inferred:`
- Borrado físico solo para staging de importación descartado; el resto de las tablas no borra: el DER exige historial en notas, seguimiento, informes y asistencia. `> Inferred:`
- Claves foráneas con `ON DELETE RESTRICT` por defecto; el vaciado solo se admite en vínculos opcionales del staging. `> Inferred:`
- JSONB únicamente para el staging de importaciones (ADR 0004).
- Pregunta abierta: estrategia final de PK (`identity` vs UUID) y nombres definitivos de tablas — TBD (owner: backend).

## Modelo por dominio

### Institución y estructura

```mermaid
erDiagram
    INSTITUCION ||--o{ CICLO_LECTIVO : "abre"
    CICLO_LECTIVO ||--o{ TURNO : "organiza"
    TURNO ||--o{ CICLO_FORMATIVO : "agrupa"
    CICLO_FORMATIVO ||--o{ CURSO : "contiene"
    CURSO ||--o{ DIVISION : "se divide"
    INSTITUCION ||--o{ AREA : "organiza"
    AREA ||--o{ MATERIA : "agrupa"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| INSTITUCION | nombre, [datos institucionales] | Una sola fila (ADR 0005); sin filtrado por tenant. `> Inferred:` datos institucionales concretos (campos de contacto, logo) |
| CICLO_LECTIVO | año, estado (abierto/cerrado) | Creado por Administrador (ADR 0010). `> Inferred:` estados del ciclo |
| TURNO | nombre | Ej.: mañana, tarde. `> Inferred:` |
| CICLO_FORMATIVO | nombre, turno_id | Ciclo Básico (1.º y 2.º) y Orientado (3.º a 5.º), DER §2 |
| CURSO | número, ciclo_formativo_id | Representa el año de cursado, DER §2 |
| DIVISION | curso_id, turno_id, nombre | Ej.: 1.1 de 2027 (DER §1) |
| AREA | nombre | Computación pertenece al Área de Matemática (Estructura v9) |
| MATERIA | area_id, nombre | |

### Legajo y matrícula

```mermaid
erDiagram
    ALUMNO ||--o{ LEGAJO : "tiene"
    INSTITUCION ||--o{ LEGAJO : "conserva"
    LEGAJO ||--o{ MATRICULA : "reune"
    DIVISION ||--o{ MATRICULA : "reune"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| ALUMNO | nombre, apellido | Búsqueda por nombre o apellido (DER §1). `> Inferred:` resto de los datos personales — ninguna fuente lista campos (DNI, nacimiento, tutores): TBD (owner: institución) |
| LEGAJO | alumno_id, institucion_id, numero | Uno por alumno + institución, creado con la primera matriculación (DER §1) |
| MATRICULA | legajo_id, division_id, vigencia_desde, vigencia_hasta | La división determina el ciclo lectivo; cambio de división conserva ambos tramos (DER §1). Alta manual por Preceptoría (ADR 0010) |

### Usuarios, sesiones y asignación docente

```mermaid
erDiagram
    USUARIO ||--o{ ASIGNACION_DOCENTE : "dicta"
    COMISION ||--o{ ASIGNACION_DOCENTE : "recibe"
    USUARIO ||--o{ REFRESH_TOKEN : "renueva"
    USUARIO ||--o{ AUDIT_LOG : "actua"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| USUARIO | dni (único en el sistema, clave de acceso), email (secundario, canal de recuperación), nombre, apellido, rol, activo, version_credenciales | Roles del piloto: Docente, Preceptoría, Administrador (ADR 0009). El **super administrador** se siembra al arrancar y da de alta todas las cuentas; no hay auto-registro (decisión del usuario; ADR 0006, 0016). El DNI vincula a su legajo cuando corresponde. Recuperación de acceso: reset por super administrador; autorecuperación por correo en etapa siguiente (ADR 0016) |
| REFRESH_TOKEN | usuario_id, token_hash, expira_en, revocado_en | Nueva entidad, no existe en el DER: refresh revocable hasheado en la base (ADR 0016, supera la sesión pura del ADR 0006). Rotación en cada renovación; cambio de contraseña o baja revoca los activos |
| AUDIT_LOG | autor_id, accion, recurso, recurso_id, fecha, detalle (JSONB) | Trazabilidad de eventos de dominio: cuentas (alta/baja/reset), correcciones de asistencia, publicación de informes, acciones del super administrador (ADR 0016) |
| ASIGNACION_DOCENTE | usuario_id, comision_id, vigencia | Alimenta «Mis materias» (DER §2); asigna Preceptoría (Estructura v9) |

### Horarios, clases y libro de aula

```mermaid
erDiagram
    DIVISION ||--o{ BLOQUE_HORARIO : "ofrece"
    BLOQUE_HORARIO ||--o{ ASIGNACION_HORARIA : "se asigna"
    COMISION ||--o{ ASIGNACION_HORARIA : "ocupa"
    COMISION ||--o{ CLASE : "registra"
    USUARIO ||--o{ CLASE : "dicta"
    CLASE ||--o{ CLASE_TEMA : "aborda"
    TEMA ||--o{ CLASE_TEMA : "figura"
    DIVISION ||--o{ DIA_SIN_CLASE : "anota"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| BLOQUE_HORARIO | division_id, dia_semana, hora_inicio, duracion_minutos | Duración configurable (DER §3) |
| ASIGNACION_HORARIA | bloque_horario_id, comision_id, vigencia_desde, vigencia_hasta | Fechas de vigencia para preservar cambios de horario (DER §3). `> Inferred:` control de solapamiento por división y por docente (Diseño funcional lo pedía; DER no lo dice) |
| CLASE | comision_id, numero, fecha, duracion_efectiva, programa_bloque_id, unidad_id, actividad_realizada, docente_id (usuario autenticado), firma (bool + fecha), observaciones | Orden del libro: Fecha → Clase → Duración → Bloque → Unidad → Temas → Actividad → Firma → Observaciones (DER §3). El bloque propuesto valida habilitación por comisión y fecha |
| CLASE_TEMA | clase_id, tema_id, origen | Temas como etiquetas; `origen` distingue los incorporados durante la cursada (DER §3) |
| DIA_SIN_CLASE | division_id, fecha, motivo | Asentado por Preceptoría (DER §3) |

### Asistencia

```mermaid
erDiagram
    ESTADO_ASISTENCIA ||--o{ ASISTENCIA : "clasifica"
    MATRICULA ||--o{ ASISTENCIA : "identifica"
    CLASE ||--o{ ASISTENCIA : "toma lista"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| ESTADO_ASISTENCIA | codigo, nombre, cuenta_como_falta, configurable | Catálogo sembrado con seis estados (ADR 0007): Presente (no falta), Ausente (falta), Llegada tarde (cómputo TBD — owner: institución), Ausente justificado (no falta), Ausente injustificado (falta), Intercambio (falta, desglosado). Admite estados adicionales (DER §3). `> Inferred:` los tres flags derivan del ADR 0007 |
| ASISTENCIA | matricula_id, clase_id, estado_id, motivo, medio_justificacion, fecha_justificacion, corregido_por, corregido_en, estado_anterior_id | Única por matrícula + clase (DER §3). Corrección de Preceptoría solo con ventana autorizada por Jefatura; cada corrección guarda autor, fecha y estado anterior (ADR 0008). En el piloto sin Jefatura activa, la ventana queda sin otorgante — TBD (owner: institución) |

### Evaluación e importación

```mermaid
erDiagram
    COMISION ||--o{ LOTE_IMPORTACION_NOTAS : "recibe"
    COMISION ||--o{ COLUMNA_NOTA : "define"
    LOTE_IMPORTACION_NOTAS |o--o{ REGISTRO_NOTA : "documenta origen"
    COLUMNA_NOTA ||--o{ REGISTRO_NOTA : "ordena"
    MATRICULA ||--o{ REGISTRO_NOTA : "identifica"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| LOTE_IMPORTACION_NOTAS | comision_id, origen (Moodle/planilla), archivo_ref, fecha, estado | El lote conserva origen, archivo y fecha (DER §4). `archivo_ref` apunta al almacenamiento de archivos — TBD (owner: infraestructura) el backend |
| STAGING_IMPORTACION | lote_id, payload (JSONB), estado | Vista previa y mapeo variable: único uso de JSONB (ADR 0004). `> Inferred:` nombre y retención del staging — TBD (owner: backend) |
| COLUMNA_NOTA | comision_id, identificador_estable, encabezado, tipo_dato, escala, periodo, orden | Identificador estable que sobrevive reimportaciones (DER §4) |
| REGISTRO_NOTA | matricula_id, columna_id, lote_id (nullable), valor, tipo_valor (numérico/textual/estado_entrega/ausente), vigente | Valor vigente por matrícula + columna (DER §4). ENC: No entrega e Incompleto equivalen a ENC calificando, conservando el detalle original (DER §4) |
| REGISTRO_NOTA_REVISION | registro_nota_id, valor_anterior, autor, fecha | «Cada corrección conserva una revisión del dato anterior» (DER §4). `> Inferred:` mecanismo tabla de historial — TBD (owner: backend) si se prefiere temporalidad |
| COLUMNA_SABER | columna_id, comision_saber_id | Vincula la columna con cada saber que evalúa (DER §4) |

### Programa y saberes (programa por división, ADR 0017)

```mermaid
erDiagram
    MATERIA ||--o{ PROGRAMA_ANUAL : "proyecta por anio"
    CURSO ||--o{ PROGRAMA_ANUAL : "ancla anio de cursado"
    PROGRAMA_ANUAL ||--o{ PROGRAMA_DIVISION : "se activa por division"
    DIVISION ||--o{ PROGRAMA_DIVISION : "cursa"
    PROGRAMA_ANUAL ||--o{ PROGRAMA_BLOQUE : "incorpora"
    BLOQUE_CONTENIDO ||--o{ PROGRAMA_BLOQUE : "se aplica"
    PROGRAMA_BLOQUE ||--o{ UNIDAD : "agrupa"
    UNIDAD ||--o{ TEMA : "contiene"
    TEMA ||--o{ TEMA_SABER : "vincula"
    SABER ||--o{ TEMA_SABER : "se reutiliza"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| BLOQUE_CONTENIDO | ciclo_lectivo_id, ciclo_formativo, cuatrimestre, codigo, nombre | Creados por Preceptoría y roles superiores; varios por cuatrimestre; códigos como CO3, CO4 (DER §5) |
| PROGRAMA_ANUAL | materia_id, division_id, curso_id (derivado de la división), ciclo_lectivo_id, version_referencia, confirmado | **Por división** (ADR 0017, supera al ADR 0011 y retoma la redacción del DER §5): único por materia+división+ciclo. Importación opcional desde otra división del mismo año (copia estructura, saberes nuevos S000x). La versión inicial queda como referencia (DER §5). |
| PROGRAMA_DIVISION | programa_anual_id, division_id | Legado del ADR 0011 — sin uso tras el ADR 0017 (el programa ya es por división) |
| UNIDAD | programa_bloque_id, nombre, letra_jerarquia (nullable), orden | Letra de jerarquía opcional (DER §6) |
| TEMA | unidad_id, nombre, numero_jerarquia (nullable), orden | Número de jerarquía opcional (DER §6) |
| TEMA_SABER | tema_id, saber_id | Un saber puede vincularse a varios temas (DER §5) |
| SABER | programa_anual_id, identificador_estable (único), texto, nodal_minimo, revision_actual | Nodal mínimo es marca del mismo saber; identificador estable para pantallas e importaciones (DER §5). Cambiar el aprendizaje esperado exige revisión que identifique la definición histórica (DER §5). `> Inferred:` tabla SABER_REVISION para el historial de definiciones — TBD (owner: backend) |
| CASILLA_UNIDAD_DIVISION | programa_division_id, unidad_id, activa | Casillas por división para activar unidades y temas (DER v9 §5). `> Inferred:` par análogo CASILLA_TEMA_DIVISION (programa_division_id, tema_id, activa) |
| AVANCE_TEMA | comision_id, tema_id, estado, fecha | Avance por división y comisión (DER v9 §5; diagrama §6) |
| PROPUESTA_SABER | programa_anual_id, tema_id, texto, autor_id, origen (libro/registros), estado_revision, saber_id (nullable) | Pertenece al programa de la división (ADR 0017); revisión en Configuración de materias con vínculo al saber definitivo (DER §5) |
| SABER_TRABAJADO | clase_id, descripcion | Registro concreto de lo practicado (DER §6: ejemplo archivos y carpetas) |
| ORIGEN_SABER | saber_trabajado_id, comision_saber_id | Reúne prácticas como origen de un nodal existente (DER §6) |
| COMISION_SABER | comision_id, saber_id | Confirma que el saber del programa se aplica a la comisión (DER §6) |

### Seguimiento de saberes

```mermaid
erDiagram
    MATRICULA ||--o{ SEGUIMIENTO_SABER : "acredita"
    COMISION_SABER ||--o{ SEGUIMIENTO_SABER : "define"
    SEGUIMIENTO_SABER ||--o{ EVIDENCIA_SABER : "documenta"
    REGISTRO_NOTA |o--o{ EVIDENCIA_SABER : "respalda"
    CLASE |o--o{ EVIDENCIA_SABER : "ubica"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| SEGUIMIENTO_SABER | matricula_id, comision_saber_id, estado (apropiado/pendiente/sin_evaluar), fecha, docente_id, evidencia_id (última) | Único estado vigente por matrícula + saber de la comisión (DER §6); visible desde cualquier tema vinculado. Recuperación posterior cambia el vigente y la celda anterior queda en historial (DER §6) |
| EVIDENCIA_SABER | seguimiento_id, origen_tipo (registro_nota/clase/evaluacion_confirmada), origen_id, fecha, resultado | Guarda estado individual, fecha y origen (DER §4, §6). `> Inferred:` origen polimórfico con par tipo + id |

### Informes de trayectoria

```mermaid
erDiagram
    CICLO_LECTIVO ||--o{ CORTE_INFORME : "define"
    CORTE_INFORME ||--o{ INFORME_TRAYECTORIA : "organiza"
    COMISION ||--o{ INFORME_TRAYECTORIA : "identifica materia"
    MATRICULA ||--o{ INFORME_TRAYECTORIA : "identifica alumno"
    INFORME_TRAYECTORIA ||--o{ INFORME_SABER : "conserva"
    INFORME_TRAYECTORIA ||--o{ RESUMEN_ASISTENCIA_DOCENTE : "conserva"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| CORTE_INFORME | ciclo_lectivo_id, numero (1–4), tipo | Cuatro cortes por ciclo (DER §7) |
| SABER_REQUERIDO_CORTE | corte_id, comision_saber_id | Qué nodales mínimos exige cada corte numérico (DER §7) |
| INFORME_TRAYECTORIA | matricula_id, comision_id, corte_id, tipo, estado, valoracion, comentarios, docente_id, fecha_cierre, publicado | Único por matrícula + comisión + corte (DER §7). Al publicar congela contenido: los cortes anteriores conservan lo publicado (DER §7). Valoraciones: informe 1 B/MB/O/ENC; cortes 2 y 4 en 7–10 con ENC/Ausente habilitadas por Preceptoría; informe 3 a criterio docente (DER §7). Editor del informe 1 = Jefatura de Preceptoría, diferida en el piloto — TBD (owner: institución) |
| INFORME_SABER | informe_id, seguimiento_id, estado_al_publicar, etiqueta | Conserva etiquetas y estado en el momento de la publicación (DER §7) |
| RESUMEN_ASISTENCIA_DOCENTE | informe_id, docente_id, clases_dadas, asistencias, porcentaje, faltas, faltas_intercambio | Congelado con el informe publicado (DER §7). `> Inferred:` snapshot al publicar vs consulta viva — TBD (owner: backend); el DER dice «se conserva con el informe publicado» |

### Convivencia (piloto y evolución)

```mermaid
erDiagram
    MATRICULA ||--o{ OBSERVACION_CONVIVENCIA : "identifica"
    COMISION ||--o{ OBSERVACION_CONVIVENCIA : "contextualiza"
    CLASE |o--o{ OBSERVACION_CONVIVENCIA : "ubica"
```

| Entidad | Campos principales | Notas |
| --- | --- | --- |
| OBSERVACION_CONVIVENCIA | matricula_id, comision_id, clase_id (nullable), autor_id, hecho, intervencion, fecha | Alcance del piloto: observaciones por alumno (DER §8). Visibilidad filtrada por rol y asignación (DER §8) |
| SOLICITUD_SANCION, DERIVACION, COMUNICACION, COMUNICACION_OBSERVACION | — | Tablas de la evolución del módulo (DER §8): sanciones con estado/fecha/resolución, derivaciones al equipo técnico, comunicaciones y avisos a familias. Se modelan en la etapa 2; no forman parte del schema del piloto |

## Invarianzas y unicidades

Lista de verificación que toda migración debe satisfacer (DER §1, §3, §4, §6, §7):

| # | Invarianza | Origen |
| --- | --- | --- |
| 1 | Un valor vigente de nota por (matricula, columna_nota) | DER §1, §4 |
| 2 | Una asistencia por (matricula, clase) | DER §1, §3 |
| 3 | Un seguimiento vigente por (matricula, comision_saber) | DER §6 |
| 4 | Un informe por (matricula, comision, corte) | DER §7 |
| 5 | La división de la matrícula pertenece a la institución del legajo | DER §1 |
| 6 | Todo registro de nota, incluido el importado, corresponde a una comisión de la misma división y ciclo lectivo que la matrícula | DER §1 |
| 7 | La clase pertenece a una comisión de la división de la matrícula que asiste | DER §3 |
| 8 | El bloque de contenidos está habilitado para la comisión y la fecha; la unidad pertenece al bloque; cada tema pertenece a la unidad | DER §3 |
| 9 | La comisión se identifica por materia + división | DER §2 |
| 10 | El saber conserva identificador estable único | DER §5 |
| 11 | Un programa anual existe por (materia, división, ciclo lectivo) — único — con importación opcional entre divisiones del mismo año | ADR 0017 (supera ADR 0011), DER §5 |

## Cómputo y derivados

- **Porcentaje de asistencia** (ADR 0007): `presentes / clases dictadas`. Cuentan como falta: Ausente, Ausente injustificado, Intercambio. No cuentan: Presente, Ausente justificado. Llegada tarde: cómputo pendiente de acuerdo institucional (por clases o por minutos) — TBD (owner: institución). Intercambio se desglosa aparte en los cierres (DER §3).
- **Jerarquía de acreditación** (DER §6, regla a implementar): la regla numérica actúa dentro de la unidad de los contenidos confirmados (acreditar nivel 2 aplica cobertura a niveles 3, 4 y siguientes de esa unidad); la regla de letras parte de la acreditación de una unidad completa y aplica según la cobertura configurada. Alcance entre bloques y cuatrimestres: pendiente (DER §6; Estado del proyecto punto 1) — TBD (owner: equipo pedagógico). Cada acreditación registra qué confirmó el docente, qué derivó de jerarquía y qué evaluación respaldó.
- **Programa ejecutado** (DER §5): se deriva de las clases efectivamente dictadas (`CLASE` + `CLASE_TEMA`) al revisar un corte o el cierre anual; **no se almacena**. La comparación clasifica temas previstos trabajados, previstos pendientes e incorporados durante la cursada.
- **Equivalencias de cierre** (DER §7): B = 7; MB = 8 o 9 a criterio docente; O = 10; ENC = 6 o menos. Los nodales mínimos cubiertos son la referencia de acreditación.

## Open questions

| Pregunta | Owner |
| --- | --- |
| Estrategia de PK (identity vs UUID) y nombres definitivos de tablas | backend |
| Retención y vaciado del staging JSONB de importaciones | backend |
| Mecanismo del historial de REGISTRO_NOTA (tabla de revisiones vs temporalidad) | backend |
| RESUMEN_ASISTENCIA_DOCENTE: snapshot al publicar vs consulta viva | backend |
| Versionado de la referencia inicial del PROGRAMA_ANUAL y del historial de definiciones de SABER | backend |
| Atributos de sesión (expiración, renovación, CSRF) | backend |
| Campos de datos del alumno (DNI, nacimiento, tutores): ninguna fuente los lista | institución |
| Cómputo de Llegada tarde (clases vs minutos) | institución |
| Ventana de corrección de asistencia: mecanismo y otorgante (Jefatura diferida en el piloto) | institución |
| Editor del informe 1 en el piloto | institución |
| Alcance de la regla de letras entre bloques y cuatrimestres | equipo pedagógico |
| Backend de almacenamiento de archivos para los originales importados | infraestructura |
