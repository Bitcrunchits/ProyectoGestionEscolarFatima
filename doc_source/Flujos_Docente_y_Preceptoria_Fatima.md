# Gestión Escolar Fátima
## Flujos de Docente y Preceptoría

**Estado de esta revisión.** Flujos reconstruidos a partir del DER v8 y la documentación funcional y organizativa. La comparación con la implementación queda pendiente. La URL local de Configuración de materias devolvió un rechazo de conexión desde el entorno de revisión y Engram devolvió HTTP 429.

El objetivo es que el agente pueda recorrer el código y la aplicación por rol, comprobar los pasos completos y corregir las diferencias respaldadas por la documentación. El docente es la primera prioridad.

### Identificación de los registros

| Concepto | Qué identifica |
| --- | --- |
| Ciclo lectivo | El año escolar del que se consultan los datos. |
| Ciclo formativo | La agrupación de cursos, por ejemplo Ciclo Básico u Orientado. |
| Curso y división | El año de cursado y su grupo concreto, por ejemplo 1.º y 1.1. |
| Comisión | La materia dictada en una división de un ciclo lectivo. Delimita el programa, las clases y las evaluaciones. |
| Matrícula | La pertenencia de un alumno a una división en un ciclo lectivo, con vigencia. Vincula asistencia, notas, convivencia y seguimiento. |
| Legajo | El historial institucional del alumno que reúne sus matrículas a través de los años. |

## 1. Flujo docente

### 1.1 Entrar a la materia y elegir la división

1. El docente entra a **Mis materias** y ve las materias asignadas, con sus divisiones y horarios.
2. Elige **Computación → curso y división**. La pantalla identifica materia, división y ciclo lectivo.
3. Desde **Curso**, accede a **Libro de aula**, **Asistencia** y **Registros** al mismo nivel. Puede buscar un alumno por nombre o apellido en la nómina. Desde Registros también puede abrir su ficha.
4. **Configuración de materias** está accesible desde las pantallas del flujo y conserva el contexto de la comisión al abrirla. La ruta `/configuracion-materias/1` es el punto propuesto para iniciar la comparación con la aplicación. En la revisión del código se debe identificar qué representa su parámetro.

### 1.2 Configurar el programa y revisar propuestas

1. Abrir **Configuración de materias** desde la comisión seleccionada. Cada materia y división tiene su propio programa para ese ciclo lectivo. Los bloques institucionales habilitados pueden aparecer en distintos programas.
2. Crear o importar la proyección inicial, revisar sus unidades y temas, y confirmarla. La proyección inicial queda disponible para comparar los contenidos previstos con lo que se trabaja durante el año.
3. Organizar el programa como **Bloque → Unidad → Tema → Saber**. Un saber puede marcarse como **Nodal mínimo** y vincularse a varios temas. La acreditación de ese saber se sigue una vez por matrícula y comisión.
4. Usar el mismo catálogo en **Libro de aula** y **Registros**. Seleccionar un saber existente lo vincula a la clase o a la evaluación según la pantalla.
5. Si falta un saber, usar **Proponer saber** desde el Libro de aula o Registros. La propuesta, con el tema y la pantalla de origen, queda pendiente en Configuración. Al revisarla, se vincula a un saber existente o se incorpora uno nuevo.
6. Comparar lo proyectado con el programa ejecutado desde las clases efectivamente realizadas y registradas. Mostrar contenidos previstos trabajados, previstos pendientes y agregados durante el año.

### 1.3 Registrar una clase y tomar asistencia

1. En **Libro de aula**, abrir la clase de la comisión. El sistema asigna el número siguiente y propone fecha, horario y duración según la asignación horaria vigente.
2. Completar en el orden acordado **Fecha → Clase (número) → Duración → Bloque de contenidos → Unidad → Temas → Actividad realizada → Firma → Observaciones**. El bloque filtra las unidades, y la unidad filtra los temas.
3. Registrar los saberes efectivamente trabajados desde el catálogo. La clase mantiene sus vínculos con el bloque y los contenidos. La firma registra quién firmó y cuándo.
4. Abrir **Asistencia** para esa clase, cargar el estado de cada alumno de la nómina vigente en la fecha y guardar. El registro corresponde a **clase + matrícula** y queda asociado a la clase dictada por ese docente.
5. Los estados de referencia son **Presente, Ausente, Justificado e Intercambio**. Preceptoría puede corregirlos en sus divisiones. **Intercambio** cuenta como falta en el porcentaje y se muestra desglosado al cierre.

### 1.4 Registrar e importar evaluaciones y acreditar saberes

1. En **Registros**, abrir la matriz de la comisión. Las filas corresponden a matrículas y las columnas a evaluaciones, prácticos, orales o recuperatorios. Crear una columna y asociar los saberes que se evalúan.
2. Para importar desde Moodle o una planilla, confirmar comisión y ciclo lectivo. En la vista previa, elegir la hoja si corresponde, cotejar los alumnos, mapear columnas y resolver coincidencias ambiguas. Mostrar las diferencias antes de confirmar una reimportación. Conservar el valor de origen y las revisiones.
3. En cada celda, guardar valoración general, comentario y detalle de entrega cuando exista. Para cada saber asociado, registrar **Apropiado**, **Pendiente** o **Sin evaluar**. Una celda en **ENC** puede contener saberes apropiados y otros pendientes.
4. Confirmar la evidencia de la evaluación para aplicar la cobertura configurada. La jerarquía numérica es opcional y opera dentro de la unidad. La jerarquía por letras requiere la confirmación de una unidad completa y su cobertura explícita.
5. Si un recuperatorio posterior demuestra el **mismo nodal**, actualizar su seguimiento a **Apropiado** y conservar la evaluación anterior. La fecha de evaluación determina la secuencia.
6. Abrir la ficha del alumno para revisar notas, asistencia, saberes y observaciones autorizadas.

### 1.5 Registrar observaciones y preparar los cortes

1. Desde la nómina o ficha, registrar una observación de convivencia con el hecho y la intervención. Vincularla a la clase cuando corresponda. Preceptoría recibe el registro dentro de su alcance. Las comunicaciones formales, sanciones y derivaciones se contemplan en la evolución del módulo.
2. En la revisión de un corte, consultar saberes apropiados, pendientes y por revisar, junto con las evidencias. El formato del cierre corresponde al corte seleccionado.
3. En los cierres de cuatrimestre, reflejar clases dadas, asistencias, porcentaje, faltas y desglose de Intercambio por docente y comisión. El informe publicado conserva la información de ese corte.

## 2. Flujo de Preceptoría

### 2.1 Asignaciones, matrícula y horarios

1. Partir de la estructura institucional que configuró Administración para el ciclo lectivo. Vincular las materias con las divisiones y asignar docentes.
2. Matricular a los alumnos en curso y división. Ante un traslado, preservar las vigencias de las matrículas para consultar los registros de cada tramo.
3. Configurar bloques horarios con día, hora y duración, y asignarlos a las comisiones. Conservar la vigencia de cada horario cuando cambie.
4. Configurar los bloques de contenidos habilitados por ciclo formativo y cuatrimestre. El docente usa esos bloques en el programa de su comisión.
5. La documentación organizativa describe asignaciones docentes que abarcan todos los turnos. Para el trabajo diario sobre libros, asistencia y convivencia, el preceptor opera en sus divisiones asignadas. Jefatura supervisa todas las divisiones de la institución. Revisar el alcance de cada acción por separado en la implementación.

### 2.2 Supervisar el libro y corregir asistencia

1. Seleccionar el ciclo lectivo y la división asignada. Abrir el libro de aula o el registro de asistencia de la clase.
2. Revisar las faltas y los registros de justificaciones. Corregir el estado de asistencia según el DER v8. El diseño prevé conservar quién cambió qué y cuándo. Cuando corresponda, registrar motivo, medio y fecha del respaldo.
3. Asentar feriados, recesos y otros días sin clase con fecha y motivo, incluso cuando el día ya pasó. Esos registros aparecen en el calendario. El número de clase y el cálculo de asistencia se reservan a las clases efectivamente dadas.
4. Revisar el desglose de **Intercambio** y las clases que todavía tienen la asistencia pendiente de cargar.

### 2.3 Seguimiento de convivencia y cierres

1. Consultar observaciones de convivencia de las divisiones asignadas y el historial autorizado del alumno. La observación por alumno es parte del piloto.
2. En la evolución del módulo, seleccionar los casos que se comunicarán a las familias. Preparar y revisar los borradores individuales. Tramitar sanciones solicitadas y derivaciones según los permisos que se definan para esas funciones.
3. **Jefatura de Preceptoría** puede editar el primer informe conceptual con **B, MB, O, ENC**. El docente elige las valoraciones de los otros cortes según los formatos documentados. En los cierres numéricos se usan **7, 8, 9 o 10** u opciones habilitadas por Preceptoría como **ENC** y **Ausente**.

## 3. Comprobaciones para el agente

| Prioridad | Comprobar en la aplicación y en el código |
| --- | --- |
| 1. Contexto docente | Identificar qué entidad resuelve `/configuracion-materias/1`. Cambiar de división y comprobar que el programa y la nómina correspondan a la comisión elegida. Verificar el retorno desde Configuración al curso de origen. |
| 2. Clase y asistencia | Verificar el orden de los campos, los filtros de bloque y unidad, la numeración, la firma y el uso de matrículas vigentes a la fecha. Comprobar que la corrección de Preceptoría se aplique al mismo registro de asistencia. |
| 3. Registros y saberes | Recorrer una importación y la revisión de diferencias. Comprobar que una propuesta permanezca pendiente hasta revisarse y que acreditar un saber vinculado a dos temas genere un solo seguimiento. Verificar que un recuperatorio posterior conserve la evidencia anterior. |
| 4. Preceptoría | Comparar el acceso de un preceptor a divisiones propias y ajenas con el alcance de Jefatura. Revisar altas, cambios de matrícula, horarios, días sin clase y acceso a observaciones. |
| 5. Cierres | Verificar el rol que edita cada corte. Comprobar que Intercambio esté incluido entre las faltas y desglosado en el cierre. Confirmar que el informe publicado conserve la información del momento del cierre. |

Para cada comprobación, registrar **resultado esperado, resultado observado, ruta o archivo de código, corrección propuesta y forma de verificarla**. Usar un caso de Computación con dos divisiones para verificar el alcance del programa y otro caso de traslado para comprobar la vigencia de la matrícula.

### Decisiones que requieren confirmación

- Alcance entre bloques o cuatrimestres de la acreditación por jerarquía de letras.
- Cómputo de **Justificado** y de otros estados de asistencia.
- Modelo institucional de la planilla de cierre y detalle de permisos pendientes para Convivencia.

### Fuentes

- El **DER v8** y el **Estado del proyecto** son la referencia para programa por división, edición de asistencia por Preceptoría y cierres. La estructura organizativa anterior describe un programa compartido y asistencia de consulta. Esos dos puntos se actualizaron en el DER. [DER de Computación](https://chatgpt.com/library?file_id=libfile_940052ff62288191b39e428429e45795&account_id=personal) · [Estado del proyecto](https://chatgpt.com/library?file_id=libfile_2f809644173c819192b7b7d4bef26b67&account_id=personal)
- Los detalles sobre asignaciones, alcance operativo y Convivencia provienen de la documentación organizativa. El diseño funcional aporta los pasos de importación y el recorrido inicial del docente. [Estructura organizativa](https://chatgpt.com/library?file_id=libfile_6116be222b94819180896826c2674dc9&account_id=personal) · [Diseño funcional](https://chatgpt.com/library?file_id=libfile_e859727731948191bc16349c0fb43721&account_id=personal)
