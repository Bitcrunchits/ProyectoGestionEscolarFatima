# DER lógico del módulo de Computación

El **legajo académico** reúne todas las matrículas y la trayectoria de un alumno en la institución. Cada **matrícula** lo vincula con una división de un ciclo lectivo. La **comisión** identifica una materia que se dicta en esa división. Por ejemplo, una matrícula en **1.1 · 2027** se usa en Computación y en las demás materias de 1.1. En cada materia cambian las actividades, las clases y los saberes que se consultan.

En la pantalla del docente, el recorrido es **Mis materias → Curso y división → Nómina → Alumno**. La búsqueda por nombre o apellido se aplica dentro de la nómina.

El modelo es lógico. Los nombres de entidades y las restricciones de abajo quedan como propuesta para la implementación. Los diagramas muestran las relaciones principales de cada módulo.

## 1. Legajo, matrículas y registros del alumno

```mermaid
erDiagram
    direction TB
    ALUMNO ||--o{ LEGAJO : "tiene"
    INSTITUCION ||--o{ LEGAJO : "conserva"
    LEGAJO ||--o{ MATRICULA : "reúne"
    DIVISION ||--o{ MATRICULA : "reúne"
    MATRICULA ||--o{ RESULTADO_ACTIVIDAD : "recibe"
    MATRICULA ||--o{ ASISTENCIA : "registra"
    MATRICULA ||--o{ SEGUIMIENTO_SABER : "acredita"
    MATRICULA ||--o{ OBSERVACION_CONVIVENCIA : "identifica"
    ACTIVIDAD ||--o{ RESULTADO_ACTIVIDAD : "evalúa"
    CLASE ||--o{ ASISTENCIA : "toma lista"
    COMISION_SABER ||--o{ SEGUIMIENTO_SABER : "define el saber"
```

Se propone un legajo por **alumno + institución**, creado con la primera matriculación. Al pasar de año, la nueva matrícula se agrega al mismo legajo. Las fechas de vigencia de cada matrícula permiten consultar en qué división cursaba el alumno en una fecha determinada. Si cambia de división durante el año, se conservan ambos tramos.

Cada resultado, asistencia, seguimiento y observación se vincula a la matrícula. La división determina el ciclo lectivo de esa matrícula. La API valida que la división de la matrícula pertenezca a la institución del legajo y que los registros, incluso los importados de Moodle, correspondan a una comisión de la misma división y ciclo lectivo. Se guarda un resultado vigente por **matrícula + actividad** y una asistencia por **matrícula + clase**.

### Consulta del legajo académico

En **Administración → Legajos**, se busca al alumno por nombre o apellido. El legajo muestra el historial de matrículas agrupado por ciclo lectivo, con curso, división y turno. Al abrir un año, se consultan todas las calificaciones registradas de sus materias, asistencia, saberes y recuperatorios. La vista obtiene esos datos de las matrículas y sus registros académicos.

El director, los vicedirectores, Secretaría y la Jefatura de Preceptoría pueden consultar los legajos académicos completos de su institución, incluidos los ciclos cerrados. El informe de rendimiento se calcula para un ciclo lectivo explícito. Las comparaciones muestran los resultados de cada ciclo por separado. Para un cambio de división dentro del mismo año, el informe reúne los tramos de ese ciclo y cuenta al alumno una sola vez en el total anual de estudiantes.

## 2. Ciclo lectivo, cursos y materias

```mermaid
erDiagram
    direction TB
    INSTITUCION ||--o{ CICLO_LECTIVO : "abre"
    CICLO_LECTIVO ||--o{ TURNO : "organiza"
    TURNO ||--o{ CICLO_FORMATIVO : "agrupa"
    CICLO_FORMATIVO ||--o{ CURSO : "contiene"
    CURSO ||--o{ DIVISION : "se divide"
    INSTITUCION ||--o{ AREA : "organiza"
    AREA ||--o{ MATERIA : "agrupa"
    MATERIA ||--o{ COMISION : "se dicta"
    DIVISION ||--o{ COMISION : "cursa"
    COMISION ||--o{ ASIGNACION_DOCENTE : "recibe"
    USUARIO ||--o{ ASIGNACION_DOCENTE : "dicta"
```

`CURSO` representa el año de cursado, por ejemplo 1.º. Preceptoría vincula las materias con las divisiones, asigna a los docentes y registra las matrículas de los alumnos. Las asignaciones docentes alimentan la pantalla **Mis materias**. La comisión se identifica por **materia + división**.

## 3. Horarios, libro de aula y asistencia

```mermaid
erDiagram
    direction TB
    DIVISION ||--o{ BLOQUE_HORARIO : "ofrece"
    BLOQUE_HORARIO ||--o{ ASIGNACION_HORARIA : "se asigna"
    COMISION ||--o{ ASIGNACION_HORARIA : "ocupa"
    COMISION ||--o{ CLASE : "registra"
    CLASE ||--o{ ASISTENCIA : "toma lista"
    ESTADO_ASISTENCIA ||--o{ ASISTENCIA : "clasifica"
    DIVISION ||--o{ DIA_SIN_CLASE : "anota"
```

| Entidad | Datos principales |
| --- | --- |
| Bloque horario | Día de la semana, hora de inicio y duración configurable. |
| Asignación horaria | Comisión que ocupa el bloque y fechas de vigencia propuestas para preservar los cambios del horario. |
| Clase | Número, fecha, duración efectiva, unidades o temas, trabajo previsto y realizado, firma y observaciones. Cada entrada forma parte del libro de aula de la comisión. |
| Día sin clase | Fecha y motivo asentados por Preceptoría. |
| Asistencia | Estado por clase y matrícula. Cuando corresponde, motivo, medio y fecha de la justificación. |

La lista de una clase se arma con las matrículas activas de su división en esa fecha. Queda pendiente definir la regla institucional de porcentajes.

## 4. Planilla editable y calificaciones

```mermaid
erDiagram
    direction TB
    COMISION ||--o{ PLANILLA : "usa"
    PERIODO ||--o{ PLANILLA : "delimita"
    PLANILLA ||--o{ FILA_PLANILLA : "contiene"
    PLANILLA ||--o{ COLUMNA_PLANILLA : "configura"
    MATRICULA |o--o{ FILA_PLANILLA : "identifica alumno"
    ACTIVIDAD |o--o{ COLUMNA_PLANILLA : "vincula"
    FILA_PLANILLA ||--o{ CELDA_AUXILIAR : "ubica"
    COLUMNA_PLANILLA ||--o{ CELDA_AUXILIAR : "tipifica"
```

| Elemento | Qué se guarda |
| --- | --- |
| Actividad | Comisión, período, nombre, tipo y escala. Un recuperatorio es un tipo de actividad. |
| Resultado de actividad | Matrícula, actividad, nota numérica o valoración cualitativa, estado de entrega y origen manual o Moodle. La nota puede estar vacía. |
| Columna de planilla | Identificador estable, tipo, orden y vínculo con actividad cuando corresponde. Una actividad puede mostrar dos columnas, **calificación** y **estado de entrega**, que usan el mismo resultado. |
| Fila de planilla | Identificador estable. Lleva matrícula si representa a un alumno. Las filas de totales o apuntes son auxiliares. |
| Celda auxiliar | Valor o fórmula en una columna libre, identificada por fila y columna. Las celdas académicas leen y escriben el resultado de actividad. |
| Opciones, reglas y bloqueos | Opciones de desplegables, validaciones, formato condicional y bloqueo de celdas o rangos. La preferencia de visibilidad corresponde a un docente y una columna. |

El período pertenece al ciclo lectivo de la comisión. Las fórmulas apuntan a identificadores estables para conservar sus referencias al reordenar la planilla. CSV y XLSX se generan a partir de los registros autorizados y de la selección de columnas.

## 5. Importación desde Moodle

```mermaid
erDiagram
    direction TB
    COMISION ||--o{ VINCULO_MOODLE : "mapea"
    COMISION ||--o{ IMPORTACION_MOODLE : "recibe"
    VINCULO_MOODLE |o--o{ IMPORTACION_MOODLE : "identifica origen"
    IMPORTACION_MOODLE ||--o{ DETALLE_IMPORTACION : "contiene"
    MATRICULA |o--o{ DETALLE_IMPORTACION : "resuelve alumno"
    ACTIVIDAD |o--o{ DETALLE_IMPORTACION : "resuelve tarea"
    RESULTADO_ACTIVIDAD |o--o{ DETALLE_IMPORTACION : "registra efecto"
```

El vínculo externo puede identificar un curso de Moodle o un curso y grupo. El detalle de importación conserva el valor de origen y permite revisar coincidencias pendientes. Al confirmar, se aplica al resultado de la **matrícula + actividad**. La vista previa muestra los conflictos con ediciones manuales y los guiones se interpretan como **Sin nota** en el archivo revisado. El estado de entrega se conserva por separado.

## 6. Programa, saberes y recuperatorios

```mermaid
erDiagram
    direction TB
    MATERIA ||--o{ PROGRAMA_ANUAL : "define"
    PROGRAMA_ANUAL |o--o{ COMISION : "se comparte"
    PROGRAMA_ANUAL ||--o{ UNIDAD : "contiene"
    UNIDAD ||--o{ TEMA : "desarrolla"
    COMISION ||--o{ AVANCE_TEMA : "marca"
    TEMA ||--o{ AVANCE_TEMA : "se trabaja"
    CLASE ||--o{ CLASE_TEMA : "aborda"
    TEMA ||--o{ CLASE_TEMA : "figura"
```

```mermaid
erDiagram
    direction TB
    PROGRAMA_ANUAL ||--o{ BLOQUE_CONTENIDO : "agrupa"
    BLOQUE_CONTENIDO ||--o{ SABER_NODAL : "contiene"
    COMISION ||--o{ COMISION_SABER : "confirma"
    SABER_NODAL ||--o{ COMISION_SABER : "se aplica"
    COMISION_SABER ||--o{ SEGUIMIENTO_SABER : "se evalúa"
    MATRICULA ||--o{ SEGUIMIENTO_SABER : "acredita"
    SEGUIMIENTO_SABER ||--o{ EVIDENCIA_SABER : "documenta"
    RESULTADO_ACTIVIDAD |o--o{ EVIDENCIA_SABER : "respalda"
```

Las clases muestran qué se trabajó. El programa de una materia para un año de cursado y ciclo lectivo puede compartirse entre divisiones, con avance y saberes confirmados por comisión. Un bloque tiene un código como `CO1` o `CO2`. El seguimiento se identifica por **matrícula + saber de la comisión** y sus evidencias conservan fecha y resultado, incluidos los recuperatorios. De ahí se obtienen los saberes apropiados y pendientes de las planillas de trayectoria.

## 7. Convivencia, sanciones y comunicaciones

```mermaid
erDiagram
    direction TB
    MATRICULA ||--o{ OBSERVACION_CONVIVENCIA : "identifica"
    COMISION ||--o{ OBSERVACION_CONVIVENCIA : "contextualiza"
    CLASE |o--o{ OBSERVACION_CONVIVENCIA : "ubica"
    OBSERVACION_CONVIVENCIA ||--o{ SOLICITUD_SANCION : "origina"
    MATRICULA ||--o{ DERIVACION : "identifica"
    OBSERVACION_CONVIVENCIA |o--o{ DERIVACION : "respalda"
    OBSERVACION_CONVIVENCIA ||--o{ COMUNICACION_OBSERVACION : "se incluye"
    COMUNICACION ||--o{ COMUNICACION_OBSERVACION : "agrupa"
```

La observación conserva autor, hecho e intervención. Las solicitudes de sanción guardan estado, fecha y resolución. Las comunicaciones pueden agrupar observaciones en un resumen para Preceptoría. Los avisos a familias son individuales y guardan canal, fecha y responsable. Las derivaciones al equipo técnico quedan asociadas al alumno mediante su matrícula y pueden originarse en una observación.

El acceso se filtra por rol, asignación docente, división de Preceptoría o área, según el registro. Queda pendiente detallar la matriz de permisos y las plantillas de los informes.

## Documentos de referencia

- [Diseño funcional del módulo de Computación](https://chatgpt.com/library?file_id=libfile_e859727731948191bc16349c0fb43721&account_id=personal)
- [Estructura organizativa confirmada](https://chatgpt.com/library?file_id=libfile_6116be222b94819180896826c2674dc9&account_id=personal)
