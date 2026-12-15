# Estructura organizativa del ciclo lectivo

**Estado** · Confirmada para el diseño de la plataforma escolar.

El ciclo lectivo es el punto de entrada de la organización anual de la institución. La jerarquía que se configura desde la aplicación web es **Ciclo lectivo → Turno → Ciclo formativo → Año de cursado → División**.

| Nivel | Qué representa | Ejemplo |
| --- | --- | --- |
| Ciclo lectivo | Período anual de la institución | 2027 |
| Turno | Rama de la organización anual | Mañana o Tarde |
| Ciclo formativo | Agrupación de años dentro del turno | Básico u Orientado |
| Año de cursado | Curso dentro de un ciclo formativo | 1.º año |
| División | Grupo concreto dentro de un año y un turno | 1.1, 1.2 o 1.3 |

## Configuración por institución

Cada turno tiene sus propios ciclos formativos, años y divisiones. Por ejemplo, en 2027 el turno Mañana puede tener las divisiones `1.1`, `1.2` y `1.3` de 1.º año. El turno Tarde puede tener una cantidad diferente de divisiones.

La institución configura la distribución de años entre Ciclo Básico y Ciclo Orientado. Una configuración puede ubicar 1.º, 2.º y 3.º en Básico y 4.º y 5.º en Orientado. Otra puede ubicar 1.º y 2.º en Básico y 3.º, 4.º y 5.º en Orientado.

## Relación con las materias

Las áreas y materias pertenecen al catálogo curricular de la institución. La oferta curricular vincula una materia del catálogo con una división del ciclo lectivo. Por ejemplo, **Computación**, del Área de Matemática, puede vincularse con **2027 → Mañana → Ciclo Básico → 1.º año → División 1.1**. Las distintas materias de esa división referencian el mismo grupo institucional.

## Responsables de la configuración y las asignaciones

El **administrador** crea el ciclo lectivo, los turnos, los ciclos formativos, los cursos y las divisiones. También configura el catálogo de áreas y espacios curriculares. Su tarea en este flujo termina cuando esa estructura queda disponible.

El **jefe de preceptores**, junto con los **preceptores**, utiliza esa estructura para realizar las asignaciones.

- Vincula los espacios curriculares con las divisiones en las que se dictan.
- El preceptor asigna a cada profesor a la materia, el curso y la división en los que da clases. Esta función abarca todos los turnos de la institución.
- Asigna a cada alumno al curso y la división en los que cursa.

## Roles y acceso a pantallas

Esta lista reúne las responsabilidades y los permisos definidos para el diseño de las pantallas.

### Dirección, Vicedirección y Secretaría

- El director, los vicedirectores y los secretarios pueden consultar el legajo académico completo de cada alumno de su institución, incluidas todas sus matrículas y calificaciones.

### Preceptor

- Asigna profesores a materias, cursos y divisiones de todos los turnos de la institución.
- Accede al libro de aula únicamente de los cursos y divisiones que tiene asignados. El sistema aplica ese alcance tanto al listado de cursos como al detalle de los registros.
- Controla la asistencia y consulta las faltas y sus justificaciones en esos grupos. El acceso a los registros de asistencia y justificaciones es de consulta.
- Puede registrar feriados, recesos y otros días sin clase en los libros de sus divisiones asignadas.
- Consulta las observaciones de convivencia de sus divisiones desde que se guardan. Revisa los antecedentes por alumno, selecciona los casos que debe comunicar a las familias, tramita las sanciones solicitadas y puede derivar casos al equipo técnico psicopedagógico.

### Jefe de preceptores

- Accede a todas las funciones de Preceptoría y supervisa la asistencia, las faltas, las justificaciones y los libros de aula de todos los cursos y divisiones de la institución.
- Puede consultar el legajo académico completo de cada alumno de su institución, incluidas todas sus matrículas y calificaciones.
- Puede consultar y supervisar el seguimiento de convivencia y la tramitación de sanciones en todas las divisiones de la institución.
- Queda pendiente definir el acceso a otras pantallas o funciones de Secretaría.

### Jefe de área

- Consulta desde el momento del guardado las observaciones registradas en las materias del área de la que es referente.

### Equipo técnico psicopedagógico

- Es un equipo institucional con rol propio que recibe derivaciones del docente o de Preceptoría. Cada derivación incluye el motivo, el apoyo solicitado y los datos del alumno pertinentes al caso.
- La acción **Contactar al equipo psicopedagógico** se habilita primero en Computación. El docente selecciona al alumno y prepara el correo. Preceptoría también puede derivar a partir de una observación del alumno.
- En el piloto, el equipo recibe las derivaciones por correo institucional. Quedan para una fase posterior las alertas dentro de la plataforma y la definición de los permisos para consultar fichas de alumnos.

## Legajo académico y rendimiento por ciclo lectivo

Cada alumno tiene un legajo académico en la institución que reúne todas sus matrículas y permite recorrer su trayectoria. En **Administración → Legajos**, los roles habilitados buscan por nombre o apellido y consultan el historial de matrículas agrupadas por ciclo lectivo. Al elegir un año pueden ver el turno, curso y división, todas las calificaciones por materia, la asistencia, los saberes y los recuperatorios registrados.

Cada informe de rendimiento se calcula para el ciclo lectivo seleccionado. Si se comparan dos años, cada ciclo muestra sus propios resultados. Si el alumno cambia de división durante el mismo año, el historial conserva las fechas de cada tramo y el informe anual recoge los datos de ambos.

## Programa compartido y avance por división

Las comisiones de una materia del mismo año de cursado pueden compartir un programa anual. En Computación de 1.º, el programa se carga una vez y se vincula a las divisiones `1.1`, `1.2` y `1.3`. Contiene las unidades y los temas previstos, que se pueden agregar, reordenar o dejar pendientes durante el año.

Cada división tiene sus propias casillas para marcar las unidades y los temas que el docente ya dio por trabajados. El libro de aula conserva el detalle de lo que se trabajó en cada clase.

## Libro de aula

El docente abre su materia y división, crea la clase en el libro de aula y desde esa misma clase abre **Tomar asistencia**. La nómina se obtiene de los alumnos asignados a la división. El docente puede comenzar con lo que prevé dar y completar el registro con lo que efectivamente trabajó.

| Campo | Qué registra |
| --- | --- |
| Número de clase | Se genera automáticamente. Para el piloto se propone una secuencia por materia y división. |
| Fecha | Día en que se dicta la clase. |
| Duración | Duración de la clase en minutos, visible como columna del libro. |
| Unidad y tema | Unidad y tema que corresponden a la clase. |
| Qué se va a dar | Contenido o actividad prevista para ese día. |
| Qué se dio | Contenido que efectivamente se trabajó. |
| Cómo se trabajó | Actividades y estrategias, por ejemplo preguntas grupales, explicación teórica o práctica. |
| Firma del docente | Firma asociada a la entrada de clase. |
| Observaciones | Anotaciones adicionales sobre la clase. |

### Calendario anual y control de Preceptoría

El libro de aula de cada curso y división muestra todas las fechas del año calendario, del 1 de enero al 31 de diciembre, en orden cronológico.

El docente registra las clases. El jefe de preceptores supervisa los libros y cada preceptor revisa los cursos y divisiones que tiene asignados. Desde el libro, Preceptoría puede agregar manualmente un feriado, un receso lectivo, vacaciones u otro motivo de un día sin clase. Puede hacerlo después de esa fecha y la anotación aparece en el día al que corresponde.

Para registrar un día sin clase basta indicar la **fecha** y el **motivo**, por ejemplo, «Feriado» o «Receso lectivo». La numeración de clases y el cálculo de asistencia se reservan para los registros de clase.

## Asistencia e informes

Se registra un estado por alumno y por clase. Los cinco estados iniciales son **Presente**, **Ausente**, **Llegada tarde**, **Ausente justificado** y **Ausente injustificado**. El estado **Ausente** sirve para registrar la falta mientras se define su justificación. La institución puede agregar un estado según sus necesidades.

Una ausencia justificada admite un motivo y un detalle escrito a mano. El docente puede anotar el medio y la fecha del respaldo. Por ejemplo, «Representación deportiva del colegio. Autorización de Dirección informada por correo electrónico el 12/05».

Los informes muestran conteos por estado y porcentajes de asistencia por alumno, división, materia y período. La fórmula se definirá cuando se confirme si el cálculo se basa en cantidad de clases o en minutos y cómo computa cada estado. Las clases pendientes de pasar lista se identifican por separado.

## Seguimiento de convivencia y comunicaciones

Desde **Computación → división → Alumnos**, el docente selecciona al estudiante y guarda una observación con el hecho, la intervención realizada y el motivo. La observación queda disponible desde que se guarda para el docente que la registró, el preceptor de la división, la Jefatura de Preceptoría y el jefe del área correspondiente. El registro interno está restringido a esos roles. El alumno y los docentes de otras materias quedan fuera de esa vista. El equipo psicopedagógico recibe la información pertinente cuando se deriva el caso.

### Selección de casos y comunicación a las familias

1. El docente puede reunir en un resumen varias observaciones del curso para Preceptoría. El preceptor consulta por alumno las observaciones de las distintas materias para identificar hechos que se repiten.
2. En el resumen, el preceptor marca con una casilla **Comunicar a la familia** para cada alumno seleccionado. Los casos que quedan como seguimiento interno pueden retomarse si hay nuevas observaciones. La selección y la revisión final corresponden al preceptor.
3. Para cada alumno seleccionado, la plataforma prepara un borrador editable con los datos del alumno, los contactos autorizados de su familia y un texto base. El preceptor completa el contexto, revisa el destinatario y envía una comunicación individual. El registro de la comunicación conserva fecha, responsable y canal. Se puede asentar el uso del cuaderno de comunicaciones en 1.º a 3.º cuando corresponda. En 4.º y 5.º el canal habitual es el correo.

### Solicitud de sanción y resolución

El profesor solicita la sanción disciplinaria y Preceptoría se encarga de aplicarla y registrarla. Dirección o Subdirección recibe la comunicación del pedido. La medida aplicada se asienta en el libro de comportamiento áulico y se comunica a la familia. Si queda pendiente o se resuelve sin aplicarla, Preceptoría deja constancia del motivo y del responsable. Dirección, Subdirección y Preceptoría definen las matrículas al inicio del año.

### Correo institucional en el piloto de Computación

Los correos de Preceptoría y del equipo psicopedagógico se cargan manualmente en la plataforma a partir del directorio que se conserva en OneDrive. La plataforma prepara borradores con destinatario, asunto y texto editable para los resúmenes a Preceptoría, las derivaciones al equipo y las comunicaciones individuales a familias. El responsable revisa el borrador y envía desde el correo institucional. Las alertas automáticas dentro de la plataforma se incorporarán en una fase posterior, al extender el módulo a otras materias.

## Saberes nodales al cierre

Al cierre del cuatrimestre o del año, el docente puede revisar un resumen de las clases efectivamente dadas para formular los saberes nodales. Una futura ayuda de IA podrá sugerir un borrador con referencias a las clases, sujeto a revisión docente. Las fichas y planillas de trayectoria registran los saberes que cada alumno apropió o tiene pendientes según sus actividades y evaluaciones.
