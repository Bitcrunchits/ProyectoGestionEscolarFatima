# DER lógico del módulo de Computación

**Versión** · 9 · 15 de diciembre de 2026 — Estados de asistencia, corrección por Preceptoría y programa anual compartido. Detalles en [Cambios de la versión 9](#cambios-de-la-versión-9).

El **legajo académico** reúne todas las matrículas y la trayectoria de un alumno en la institución. Cada **matrícula** lo vincula con una división de un ciclo lectivo. La **comisión** identifica una materia que se dicta en esa división. Por ejemplo, una matrícula en **1.1 · 2027** se usa en Computación y en las demás materias de 1.1. En cada materia cambian las clases, los registros de notas y los saberes que se consultan.

En la pantalla del docente, **Mis materias** muestra las materias asignadas y sus cursos y divisiones. Dentro de **Curso**, la búsqueda por nombre o apellido se aplica a la nómina. **Registros** también permite abrir la ficha del alumno.

El modelo es lógico. Los nombres de entidades y las restricciones de abajo quedan como propuesta para la implementación. Los diagramas muestran las relaciones principales de cada módulo.

## Alcance del piloto

El piloto se concentra en **Computación por división y ciclo lectivo**. Incluye la nómina de alumnos, el libro de aula, la asistencia, las observaciones de comportamiento, la importación de notas y del programa inicial, la comparación con el programa ejecutado y los cuatro informes de trayectoria.

La planilla incrustada sirve para crear columnas de evaluación, registrar su corrección y conciliar las notas importadas. La publicación de actividades, la recepción de entregas y el editor avanzado de planillas quedan para una etapa posterior. En el piloto se pueden registrar recuperatorios en la matriz o importar sus notas desde un archivo. El seguimiento de convivencia de esta etapa se centra en las observaciones por alumno.

### Pantallas y acceso propuestos

| Pantalla | Uso |
| --- | --- |
| **Configuración de materias** | Creación, importación y edición del programa compartido de cada materia y año del ciclo lectivo, vinculado a las divisiones que lo cursan. Organiza bloques, unidades, temas y saberes, con sus jerarquías opcionales y la marca de nodal mínimo. El programa puede ajustarse durante el año. Permite revisar las propuestas de saberes. Su acceso está disponible desde todas las pantallas. |
| **Curso** | Selección de materia, curso y división. Reúne la nómina y los accesos **Libro de aula**, **Asistencia** y **Registros** al mismo nivel. |
| **Registros** | Se abre dentro de Curso. Muestra la matriz y la ficha de los alumnos de esa división. Usa el catálogo del programa para etiquetar las evidencias. |
| **Informes** | Acceso previsto dentro de Curso para una etapa posterior de la interfaz. Presentará los cierres y formularios por alumno ya definidos en este documento. |

## 1. Legajo, matrículas y registros del alumno

```mermaid
erDiagram
    direction TB
    ALUMNO ||--o{ LEGAJO : "tiene"
    INSTITUCION ||--o{ LEGAJO : "conserva"
    LEGAJO ||--o{ MATRICULA : "reúne"
    DIVISION ||--o{ MATRICULA : "reúne"
    MATRICULA ||--o{ REGISTRO_NOTA : "recibe"
    MATRICULA ||--o{ ASISTENCIA : "registra"
    MATRICULA ||--o{ SEGUIMIENTO_SABER : "acredita"
    MATRICULA ||--o{ OBSERVACION_CONVIVENCIA : "identifica"
    COLUMNA_NOTA ||--o{ REGISTRO_NOTA : "ordena"
    CLASE ||--o{ ASISTENCIA : "toma lista"
    COMISION_SABER ||--o{ SEGUIMIENTO_SABER : "define el saber"
```

Se propone un legajo por **alumno + institución**, creado con la primera matriculación. Al pasar de año, la nueva matrícula se agrega al mismo legajo. Las fechas de vigencia de cada matrícula permiten consultar en qué división cursaba el alumno en una fecha determinada. Si cambia de división durante el año, se conservan ambos tramos.

Cada resultado, asistencia, seguimiento y observación se vincula a la matrícula. La división determina el ciclo lectivo de esa matrícula. La API valida que la división de la matrícula pertenezca a la institución del legajo y que los registros, incluso los importados de Moodle, correspondan a una comisión de la misma división y ciclo lectivo. Se guarda un valor vigente por **matrícula + columna de nota** y una asistencia por **matrícula + clase**.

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

Para la organización definida, el **Ciclo Básico** comprende 1.º y 2.º. El **Ciclo Orientado** comprende 3.º, 4.º y 5.º.

## 3. Horarios, libro de aula y asistencia

La clase es una sesión del libro de aula para toda la comisión, por ejemplo, Computación de 1.1 en 2027. Se guarda una vez y se vincula con cada matrícula de la nómina a través de la asistencia individual. Por ejemplo, un mismo registro de clase puede tener 22 registros de asistencia, uno para cada matrícula.

```mermaid
erDiagram
    direction TB
    DIVISION ||--o{ BLOQUE_HORARIO : "ofrece"
    BLOQUE_HORARIO ||--o{ ASIGNACION_HORARIA : "se asigna"
    COMISION ||--o{ ASIGNACION_HORARIA : "ocupa"
    COMISION ||--o{ CLASE : "registra"
    USUARIO ||--o{ CLASE : "dicta"
    CLASE ||--o{ ASISTENCIA : "toma lista"
    MATRICULA ||--o{ ASISTENCIA : "identifica alumno"
    ESTADO_ASISTENCIA ||--o{ ASISTENCIA : "clasifica"
    DIVISION ||--o{ DIA_SIN_CLASE : "anota"
```

| Entidad | Datos principales |
| --- | --- |
| Bloque horario | Día de la semana, hora de inicio y duración configurable. |
| Asignación horaria | Comisión que ocupa el bloque y fechas de vigencia propuestas para preservar los cambios del horario. |
| Clase | Fecha, número de clase, duración efectiva, bloque de contenidos, unidad, temas, nombre de la actividad realizada, docente que dictó la clase, firma y observaciones sobre temas y saberes. Cada entrada forma parte del libro de aula de la comisión. |
| Día sin clase | Fecha y motivo asentados por Preceptoría. |
| Asistencia | Estado por clase y matrícula. Cuando corresponde, motivo, medio y fecha de la justificación. |

### Qué trae la clase y qué registra el docente

| Momento | Comportamiento |
| --- | --- |
| Al abrir una clase | El libro trae materia, división y ciclo lectivo de la comisión. Asigna el siguiente número y propone la fecha, el horario y la duración según los bloques horarios vigentes. Ofrece los bloques de contenidos del programa habilitados para el ciclo formativo y el cuatrimestre de la clase. También carga la nómina de matrículas activas en esa fecha. |
| Al completar el libro | El docente elige el bloque de contenidos, selecciona una unidad y agrega uno o más temas como etiquetas. Escribe el nombre de la actividad realizada y puede añadir qué dio, cómo trabajó y la duración efectiva. En Observaciones amplía los temas o saberes trabajados y lo que quedó pendiente. Firma con una tilde junto a su nombre. El sistema guarda el usuario autenticado y la fecha de firma. En la misma sesión se registra la asistencia por clase y matrícula. |
| Al registrar lo trabajado | El docente selecciona, como etiquetas, los saberes del programa que trabajó en esa clase. Puede ajustar la selección y agregar observaciones sobre cómo se abordó cada saber. Si falta una etiqueta, puede proponerla para su revisión en Configuración de materias. |

### Columna de bloque de contenidos

El orden del libro es **Fecha → Clase (número) → Duración → Bloque de contenidos → Unidad → Temas → Actividad realizada → Firma → Observaciones**. El desplegable de bloque muestra el código y el nombre configurados por Preceptoría. El bloque filtra las unidades, y la unidad filtra los temas. Desde el desplegable, **Agregar tema** puede abrir el formulario común de Configuración de materias con la unidad elegida. El tema queda identificado como incorporado durante la cursada, con alcance para esa comisión. La proyección inicial sirve como referencia para la comparación.

El backend entrega al frontend bloques con identificador, código, nombre y cuatrimestre, unidades con su identificador de bloque del programa, y temas con su identificador de unidad y origen. La clase guarda un identificador de `PROGRAMA_BLOQUE`, la unidad elegida y los temas en `CLASE_TEMA`. Al guardar contenido trabajado se valida que el bloque esté habilitado para la comisión y la fecha, que la unidad pertenezca a ese bloque y que cada tema pertenezca a la unidad seleccionada. En el borrador, la selección se puede completar más tarde.

### Asistencia editable por Preceptoría

**Asistencia** se abre desde Curso y muestra las matrículas vigentes de la misma división y ciclo lectivo para la clase seleccionada. Cada docente registra su propia asistencia en las clases que dicta. **Preceptoría consulta esos registros** y puede corregirlos solo dentro de una autorización otorgada por **Jefatura de Preceptoría**, sea caso por caso o como ventana de tiempo, por ejemplo los primeros días hábiles. Cada corrección conserva autor, fecha y estado anterior, además del estado nuevo, para dejar auditoría del cambio.

El catálogo se siembra con seis estados: **Presente**, **Ausente**, **Llegada tarde**, **Ausente justificado**, **Ausente injustificado** e **Intercambio**. **Presente** no cuenta como falta. **Ausente** y **Ausente injustificado** cuentan como falta. **Ausente justificado** no cuenta como falta. **Llegada tarde** tiene el cómputo pendiente de acuerdo institucional, que definirá si se calcula por clases o por minutos. **Intercambio** indica que el alumno se encuentra en otro país participando de un intercambio cultural. Cada clase con ese estado cuenta como una falta para el total y el porcentaje general de asistencia. El cierre muestra por separado cuántas faltas corresponden a Intercambio. El catálogo admite estados adicionales y queda pendiente definir el cómputo de **Llegada tarde** y de los demás estados que se incorporen.

## 4. Matriz de evaluación e importación

La matriz se puede crear en el sistema o importar desde Moodle y planillas de distintos orígenes. Para la primera versión se propone admitir **CSV, XLSX y ODS** con mapeo de columnas. El docente selecciona la comisión y confirma el ciclo lectivo. En la vista previa puede elegir la hoja, revisar cómo se reconocieron los alumnos, mapear las cabeceras y vincular sus textos con unidades, temas y etiquetas de saberes. Las etiquetas se pueden crear o ajustar al revisar la importación. Las filas ambiguas quedan pendientes hasta que el docente las resuelva.

```mermaid
erDiagram
    direction TB
    COMISION ||--o{ LOTE_IMPORTACION_NOTAS : "recibe"
    COMISION ||--o{ COLUMNA_NOTA : "define"
    LOTE_IMPORTACION_NOTAS |o--o{ REGISTRO_NOTA : "documenta origen"
    COLUMNA_NOTA ||--o{ REGISTRO_NOTA : "ordena"
    MATRICULA ||--o{ REGISTRO_NOTA : "identifica alumno"
```

El lote conserva el origen, el archivo y la fecha. La **columna de nota** tiene un identificador estable y describe el encabezado, el tipo de dato y, cuando corresponde, la escala y el período. El **registro de nota** contiene el valor de origen para una matrícula y una columna, con el tipo identificado. Puede ser un número, una valoración textual, un estado de entrega o un valor ausente. Al reimportar se reutiliza la columna confirmada y se muestran las diferencias antes de aplicarlas. Cada corrección conserva una revisión del dato anterior. La planilla muestra el valor vigente por matrícula y columna.

### Columnas, celdas y saberes evaluados

En **Curso → Registros**, la planilla muestra una fila por alumno y una columna por evidencia, por ejemplo, una evaluación, un trabajo práctico o un oral. Las cabeceras muestran unidades, temas, saberes y nodales mínimos. Cada columna se puede vincular con varios saberes mediante etiquetas tomadas del mismo catálogo que usa el libro de aula. Las jerarquías opcionales se definen en Configuración de materias. La planilla permite revisar coincidencias, resolver discrepancias y abrir la ficha del alumno. El sistema valida que cada matrícula corresponda a la división y el ciclo lectivo de la comisión elegida.

El docente puede editar la valoración general y el comentario de cada celda con números o letras según su criterio. **No entrega** e **Incompleto** equivalen a **ENC** al calificar. Se conserva el detalle original de la entrega y el comentario para explicar el resultado. Al abrir la celda, el docente puede valorar por separado cada saber vinculado como **Apropiado**, **Pendiente** o **Sin evaluar**. Por ejemplo, una celda puede quedar en ENC y registrar dos nodales apropiados y uno pendiente.

```mermaid
erDiagram
    direction TB
    COLUMNA_NOTA ||--o{ COLUMNA_SABER : "evalúa"
    COMISION_SABER ||--o{ COLUMNA_SABER : "vincula"
    COLUMNA_SABER |o--o{ EVIDENCIA_SABER : "contextualiza"
    REGISTRO_NOTA |o--o{ EVIDENCIA_SABER : "respalda"
    SEGUIMIENTO_SABER ||--o{ EVIDENCIA_SABER : "documenta"
```

`COLUMNA_SABER` vincula la columna con cada saber que evalúa. `EVIDENCIA_SABER` guarda el estado individual, la fecha y el origen. Cuando surge de una celda, queda vinculada a la matrícula de ese registro y al saber de esa columna. Una calificación general importada puede completarse luego con la valoración por saber.

## 5. Programa proyectado y programa ejecutado

Al inicio del año se importa o se crea la proyección del programa desde **Configuración de materias** y se confirman sus unidades y temas. La versión inicial queda como referencia. El programa anual es compartido por materia y año de cursado dentro del ciclo lectivo: se carga una vez y se vincula a las divisiones que cursan ese año, por ejemplo Computación de 1.º en 1.1, 1.2 y 1.3. Cada división tiene sus propias casillas para activar las unidades y los temas, y el avance se registra por división y comisión. El avance y las clases se consultan por comisión.

### Catálogo del programa y propuestas

**Configuración de materias** es el punto de edición del catálogo **Bloque → Unidad → Tema → Saber**. Se puede abrir desde todas las pantallas y muestra el contexto de la materia, año y ciclo lectivo seleccionados. **Nodal mínimo** es una marca del mismo saber. El saber conserva un identificador estable para reutilizarlo en las pantallas y en las importaciones.

- **Libro de aula** busca en ese catálogo y vincula los saberes trabajados con sus clases. **Registros** busca en el mismo catálogo y vincula los saberes evaluados con sus columnas. Cada pantalla guarda sus referencias y su historial.
- Desde el libro o desde Registros, **Proponer saber** guarda una propuesta para Configuración de materias, con el tema y su origen. En la revisión se muestran coincidencias del programa y se puede vincular con un saber existente o dar de alta uno nuevo. La propuesta queda pendiente hasta su revisión.
- Un saber del programa puede vincularse a varios temas mediante `TEMA_SABER`. En la trayectoria se usa el mismo identificador y se registra **un solo estado de acreditación por alumno y comisión**, visible desde cualquiera de esos temas.
- Se propone mantener el identificador al corregir la redacción. Si cambia el aprendizaje que se espera demostrar, se propone registrar una revisión que permita identificar qué definición se usó en cada registro histórico. Los informes publicados conservan su contenido.

`PROPUESTA_SABER` pertenece al programa compartido de la materia y año. Conserva el texto propuesto, el tema, el autor, el origen en Libro de aula o Registros y el estado de revisión. Si se incorpora al catálogo, guarda el vínculo con el saber definitivo.

### Bloques configurados por Preceptoría

Preceptoría y los roles superiores autorizados crean los bloques de contenidos. Cada bloque tiene nombre, código, ciclo lectivo, ciclo formativo y cuatrimestre. Pueden configurar varios para el mismo cuatrimestre. `CO3` y `CO4` son ejemplos de códigos.

`PROGRAMA_BLOQUE` vincula el programa de una materia y año con un bloque habilitado para su ciclo lectivo y formativo. Un mismo bloque puede aplicarse a distintos programas. Cada programa conserva en esa vinculación sus propias unidades. Los temas pertenecen a una unidad y los saberes del programa pueden vincularse a varios temas. Un saber se puede marcar como nodal mínimo.

```mermaid
erDiagram
    direction TB
    CICLO_LECTIVO ||--o{ BLOQUE_CONTENIDO : "organiza"
    BLOQUE_CONTENIDO ||--o{ PROGRAMA_BLOQUE : "se aplica"
    PROGRAMA_ANUAL ||--o{ PROGRAMA_BLOQUE : "incorpora"
    PROGRAMA_BLOQUE ||--o{ UNIDAD : "agrupa"
    PROGRAMA_BLOQUE |o--o{ CLASE : "contextualiza"
    UNIDAD |o--o{ CLASE : "contextualiza"
    UNIDAD ||--o{ TEMA : "contiene"
```

### Comparación con lo ejecutado

Durante el año, el docente firma las clases y registra el tema y lo trabajado. Al revisar un corte o el cierre anual, se genera el programa ejecutado desde las clases efectivamente realizadas y registradas. La comparación muestra **temas previstos trabajados, temas previstos pendientes y temas incorporados durante la cursada**, con enlaces a las clases correspondientes. La proyección queda disponible para comparar aunque se agreguen temas durante el año.

## 6. Saberes trabajados y saberes nodales mínimos

### Del tema planificado al saber trabajado

```mermaid
erDiagram
    direction TB
    COMISION ||--o| PROGRAMA_ANUAL : "tiene su programa"
    PROGRAMA_ANUAL ||--o{ PROGRAMA_BLOQUE : "incorpora"
    PROGRAMA_BLOQUE ||--o{ UNIDAD : "agrupa"
    UNIDAD ||--o{ TEMA : "desarrolla"
    COMISION ||--o{ AVANCE_TEMA : "marca"
    TEMA ||--o{ AVANCE_TEMA : "se trabaja"
    CLASE ||--o{ CLASE_TEMA : "aborda"
    TEMA ||--o{ CLASE_TEMA : "figura"
```

Los temas identifican contenidos del programa. La clase conserva qué se trabajó realmente. Por ejemplo, para el tema **Archivos y carpetas**, el docente puede registrar en la clase n.º 8 que el grupo practicó **crear carpetas, nombrar archivos y guardarlos en su ubicación correspondiente**. El registro de un saber trabajado describe esa práctica concreta.

### Jerarquía opcional del programa

La pantalla **Configuración de materias** muestra **Bloque de contenidos → Unidad → Tema → Saberes**. Al revisar una importación o corregir el programa, el docente puede crear y editar saberes en la misma pantalla, marcar cuáles son nodales mínimos y completar la jerarquía según su criterio pedagógico.

| Campo | Dónde se configura | Efecto |
| --- | --- | --- |
| Letra de jerarquía | Unidad. Puede quedar vacía. | Cuando el docente acredita una unidad completa y se configuró cobertura para esa unidad, puede acreditar unidades de letras posteriores dentro del alcance definido. Por ejemplo, B puede cubrir C, D y E. |
| Número de jerarquía | Tema o saber. Puede quedar vacío. | Al acreditar un contenido de nivel 2, se aplica la cobertura a los contenidos de niveles 3, 4 y siguientes dentro de la misma unidad. Un tema se acredita cuando están cubiertos sus saberes requeridos. |

La letra y el número son independientes. Una unidad sin letra admite jerarquía numérica interna. Cuando un elemento queda sin nivel, el docente puede acreditarlo directamente mediante la evaluación o por la cobertura explícita de una unidad completa. El orden en que se muestran las unidades y los temas en pantalla se configura de forma independiente.

La acreditación empieza cuando el docente confirma una evaluación aprobada para un alumno e indica qué contenidos demuestra. En esa confirmación puede indicar que la evaluación acredita **la unidad completa**. La regla numérica actúa en la unidad de los contenidos confirmados. La regla de letras actúa a partir de la acreditación de la unidad completa y según su cobertura configurada. Se mantiene pendiente definir si el alcance entre unidades es el mismo bloque o puede atravesar bloques y cuatrimestres del mismo programa.

Como propuesta de interfaz, la confirmación puede mostrar los temas, saberes y unidades que quedarán acreditados. Se registra por matrícula qué acreditó directamente el docente, qué se acreditó por jerarquía y qué evaluación lo respaldó.

### Origen del saber nodal

Se propone guardar cada saber trabajado con su clase de origen y vincularlo al saber correspondiente del catálogo. Al revisar el período, el docente puede reunir registros de una o varias clases como origen de un nodal existente o dejar una propuesta para Configuración de materias. Los nodales mínimos se identifican en el catálogo del programa y forman el núcleo requerido de acreditación. El mismo saber puede aparecer en varios temas de su programa. Las referencias a lo efectivamente trabajado se conservan por comisión.

```mermaid
erDiagram
    direction TB
    CLASE ||--o{ SABER_TRABAJADO : "registra"
    SABER_TRABAJADO ||--o{ ORIGEN_SABER : "aporta"
    COMISION_SABER ||--o{ ORIGEN_SABER : "documenta origen"
    SABER ||--o{ COMISION_SABER : "se aplica"
```

Cada referencia de origen vincula un saber trabajado con un saber nodal de la misma comisión. El docente puede, por ejemplo, reunir prácticas de las clases 8 y 9 para documentar **Organiza archivos en una estructura de carpetas y los recupera**.

### Apropiación por alumno

```mermaid
erDiagram
    direction TB
    PROGRAMA_ANUAL ||--o{ SABER : "contiene"
    TEMA ||--o{ TEMA_SABER : "vincula"
    SABER ||--o{ TEMA_SABER : "se reutiliza"
    COMISION ||--o{ COMISION_SABER : "confirma"
    SABER ||--o{ COMISION_SABER : "se aplica"
    COMISION_SABER ||--o{ SEGUIMIENTO_SABER : "se evalúa"
    MATRICULA ||--o{ SEGUIMIENTO_SABER : "acredita"
    SEGUIMIENTO_SABER ||--o{ EVIDENCIA_SABER : "documenta"
    REGISTRO_NOTA |o--o{ EVIDENCIA_SABER : "respalda"
    CLASE |o--o{ EVIDENCIA_SABER : "ubica observación"
```

El seguimiento se identifica por **matrícula + saber de la comisión**. Una nota importada, incluido un recuperatorio, o una observación pedagógica individual anotada en clase puede servir de evidencia. Cada evidencia conserva la fecha, el resultado y su origen. La asistencia registra la presencia. La valoración del docente, respaldada por evidencia individual, determina la apropiación que se muestra en la trayectoria.

### Recuperación de un nodal en una columna posterior

Si un nodal quedó **Pendiente** en una columna y, en otra evaluación posterior, el docente confirma que el alumno apropió **ese mismo nodal**, el seguimiento vigente pasa a **Apropiado**. La celda anterior, su calificación y su detalle quedan en el historial. La comparación entre columnas usa la fecha de evaluación del mismo nodal. La posición visual de la columna y el orden de importación se pueden cambiar sin alterar esa secuencia. Una celda **Sin evaluar** todavía no aporta una valoración del nodal.

La jerarquía del programa relaciona saberes distintos cuando el docente confirma esa cobertura. Para recuperar el mismo nodal en otra columna, el criterio entre evidencias es su secuencia temporal.

## 7. Ficha del alumno e informes de trayectoria

Desde **Mis materias → Curso y división → Registros**, el docente abre la **ficha del alumno**. La ficha muestra, para su matrícula y materia, las notas de Moodle y de otras planillas, las clases y su asistencia, las observaciones de comportamiento según sus permisos, y los saberes vinculados a lo trabajado. El docente concilia las evidencias y registra su valoración.

- **Saberes apropiados.** Etiquetas confirmadas por el docente con su evidencia.
- **Saberes no apropiados.** Etiquetas de saberes evaluados que siguen pendientes de apropiación. Se pueden usar en los comentarios del informe.
- **Sugerencias de saberes.** El desplegable trae etiquetas del catálogo y propuestas derivadas del libro de aula. El docente puede seleccionar, agregar o editar una propuesta, confirmar su clasificación y agregar un comentario. Los saberes todavía sin evaluación quedan **por revisar**.

Los dos campos editables se ven como un campo de texto con etiquetas. Cada etiqueta apunta a un saber identificado. El mismo saber tiene un único estado vigente por matrícula y comisión. Al moverlo de No apropiados a Apropiados, se registra la fecha, el docente y la evidencia. La unión de ambos campos muestra los saberes evaluados. El subconjunto de **nodales mínimos** es la referencia propuesta para la acreditación. Los saberes se distinguen en pantalla con su tipo.

### Los cuatro informes

| Orden | Informe | Valor | Edición y comentarios |
| --- | --- | --- | --- |
| 1 | Primer informe conceptual | **B** (Bien), **MB** (Muy bien), **O** (Óptimo) o **ENC** (En curso). | Edición desde el perfil Jefatura de Preceptoría. |
| 2 | Nota parcial · cierre del primer cuatrimestre | **7, 8, 9 o 10**. Opciones como **ENC**, **Ausente** u otras habilitadas por Preceptoría. | El docente elige la nota según la evidencia y el formato de cierre. |
| 3 | Tercer informe | Valoración a criterio docente. | El docente edita la valoración y los comentarios. |
| 4 | Cierre de trayectoria anual · cierre del segundo cuatrimestre | **7, 8, 9 o 10**. Opciones como **ENC**, **Ausente** u otras habilitadas por Preceptoría. | El docente elige la nota y registra los comentarios de cierre. |

Las notas importadas conservan su escala y valor. Si el docente parte de una valoración cualitativa al cerrar el cuatrimestre, **B equivale a 7**, **MB a 8 o 9 a criterio docente**, **O a 10** y **ENC representa 6 o menos**. Los nodales mínimos exigidos son la referencia para acreditar. Con los mínimos cubiertos, la nota se decide según las evidencias y el criterio docente. El sistema puede mostrar cuáles siguen pendientes o sin evaluar durante la revisión del informe.

```mermaid
erDiagram
    direction TB
    CICLO_LECTIVO ||--o{ CORTE_INFORME : "define"
    CORTE_INFORME ||--o{ INFORME_TRAYECTORIA : "organiza"
    COMISION ||--o{ INFORME_TRAYECTORIA : "identifica materia"
    MATRICULA ||--o{ INFORME_TRAYECTORIA : "identifica alumno"
    INFORME_TRAYECTORIA ||--o{ INFORME_SABER : "conserva"
    SEGUIMIENTO_SABER ||--o{ INFORME_SABER : "aporta valoración"
    INFORME_TRAYECTORIA ||--o{ RESUMEN_ASISTENCIA_DOCENTE : "conserva"
    USUARIO ||--o{ RESUMEN_ASISTENCIA_DOCENTE : "identifica docente"
```

La relación **SABER_REQUERIDO_CORTE** guarda qué nodales mínimos de la comisión se exigen en cada corte numérico. El **historial de seguimiento** vincula cada cambio de estado con el saber del alumno, su fecha y su evidencia.

Hay un informe por **matrícula + comisión + corte**. Guarda el tipo de informe, estado, valoración o nota, comentarios, docente y fecha de cierre. Al publicar, conserva las etiquetas y su estado en ese momento. Si un saber mejora después, el seguimiento vigente se actualiza y el próximo informe puede reflejar el cambio. Los cortes anteriores conservan lo publicado.

Al cerrar el informe se genera un formulario por alumno con **Saberes apropiados** y **Saberes que debe acreditar**, agrupados por bloque y unidad. Las valoraciones directas y las derivadas de jerarquía alimentan el mismo formulario a partir del estado confirmado para ese corte. Los saberes todavía por revisar se identifican durante la revisión docente y se clasifican antes de integrar una lista de acreditación o deuda.

Las planillas de cierre agrupan las unidades y los temas trabajados y los saberes apropiados o pendientes por **código y nombre de bloque**. Cada corte usa los bloques que le corresponden. El cierre anual puede reunir los dos cuatrimestres, con sus bloques separados. La presentación final se ajustará al modelo de planilla de la institución.

### Asistencia en los cierres cuatrimestrales

Al final de los cierres del **primer y segundo cuatrimestre** se presenta, por docente y comisión, la **cantidad de clases dadas**, la **cantidad de asistencias** y el **porcentaje de asistencia** de cada alumno. También se muestran el total de faltas y, dentro de ese total, cuántas fueron por **Intercambio**. El resumen se obtiene de las clases efectivamente dictadas por ese docente durante el cuatrimestre y de los registros de la matrícula. Se conserva con el informe publicado.

El desglose permite considerar la asistencia junto con las evidencias de apropiación de saberes al decidir la acreditación.

## 8. Observaciones de comportamiento y evolución de Convivencia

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

En el piloto, cada observación de comportamiento se registra por matrícula y comisión y puede vincularse a una clase. Conserva autor, hecho e intervención. La ficha muestra las observaciones según los permisos definidos. Los demás vínculos del diagrama forman parte de la evolución del módulo. Las solicitudes de sanción guardan estado, fecha y resolución. Las comunicaciones pueden agrupar observaciones en un resumen para Preceptoría. Los avisos a familias son individuales y guardan canal, fecha y responsable. Las derivaciones al equipo técnico quedan asociadas al alumno mediante su matrícula y pueden originarse en una observación.

El acceso se filtra por rol, asignación docente, división de Preceptoría o área, según el registro. Queda pendiente detallar la matriz de permisos y las plantillas de los informes.

## Persistencia propuesta para el piloto

**PostgreSQL** es la base principal. En tablas se guardan los programas confirmados, los bloques, las unidades, los temas, los saberes y sus vínculos, junto con matrículas, clases, asistencia, comportamiento, notas e informes. La vista previa de un programa importado puede guardarse en **JSONB** para revisar su estructura variable y su mapeo. Los archivos originales se guardan en almacenamiento de archivos, con su referencia en PostgreSQL.

La confirmación de una importación registra la versión del programa y sus vínculos en una transacción. Una importación fallida queda disponible para revisión y el programa confirmado anterior sigue vigente. MongoDB queda como alternativa para evaluar si surge un repositorio documental independiente.

## Cambios de la versión 9

La versión 9 incorpora tres decisiones ya aceptadas, registradas en los ADR del repositorio.

- **Estados de asistencia.** El catálogo se siembra con seis estados —Presente, Ausente, Llegada tarde, Ausente justificado, Ausente injustificado e Intercambio— con el cómputo de cada uno (§3). El cómputo de **Llegada tarde** queda pendiente de acuerdo institucional. Ver [ADR 0007](docs/adr/0007-attendance-states-seed.md) (seis estados de asistencia y cómputo).
- **Corrección de asistencia por Preceptoría.** La corrección queda permitida solo dentro de una autorización otorgada por Jefatura de Preceptoría, caso por caso o como ventana de tiempo, y cada corrección conserva autor, fecha y estado anterior (§3). Ver [ADR 0008](docs/adr/0008-preceptoria-attendance-correction-window.md) (corrección con ventana autorizada y auditoría).
- **Programa anual compartido.** El programa anual es compartido por materia y año de cursado y se vincula a las divisiones que cursan ese año, con casillas de activación por división y avance por división y comisión (§5). Supera la redacción por división de la versión 8. Ver [ADR 0011](docs/adr/0011-shared-annual-program.md) (programa anual compartido por materia y año).

Los diagramas y las demás secciones conservan la redacción de la versión 8 en todo lo que estas decisiones no alcanzan.

## Documentos de referencia

- [Diseño funcional del módulo de Computación](https://chatgpt.com/library?file_id=libfile_e859727731948191bc16349c0fb43721&account_id=personal)
- [Estructura organizativa confirmada](https://chatgpt.com/library?file_id=libfile_6116be222b94819180896826c2674dc9&account_id=personal)
