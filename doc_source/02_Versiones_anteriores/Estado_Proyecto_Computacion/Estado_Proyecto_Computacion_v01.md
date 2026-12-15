# Estado del proyecto de Computación

**Corte de trabajo** · 1 de diciembre de 2026  
**Estado** · Diseño del piloto. El DER ya incorpora la matriz de evaluación, el orden del libro de aula, la asistencia editable por Preceptoría y la propuesta de catálogo compartido.

## Pantallas y catálogo

| Pantalla | Función |
| --- | --- |
| **Configuración de materias** | Se crea o importa el programa y se ajusta durante el año. La organización es **Bloque de contenidos → Unidad → Tema → Saber**. Nodal mínimo es una marca del mismo saber. La letra de unidad y el nivel numérico de tema o saber son opcionales. |
| **Curso** | Reúne los alumnos de una materia y división. **Libro de aula**, **Asistencia** y **Registros** son accesos al mismo nivel. |
| **Registros** | Dentro de Curso. Una fila por alumno y una columna por evaluación, práctico u oral. La matriz se puede crear, importar y ajustar. Sus etiquetas usan el catálogo de Configuración de materias. |
| **Informes** | Acceso previsto para más adelante dentro de Curso. Los cierres y formularios por alumno ya tienen reglas definidas en el DER. |

**Propuesta para evitar duplicados.** El Libro de aula y Registros seleccionan por identificador un saber del mismo catálogo. Crear o editar desde cualquiera de esas pantallas abriría el formulario común, con el tema preseleccionado y las coincidencias visibles. Los cambios de redacción conservan el identificador. Si cambia el aprendizaje esperado, se propone guardar una revisión que permita identificar qué definición se usó en cada registro histórico.

## Reglas de trabajo

- **Legajo y matrícula.** Un legajo por alumno e institución. La matrícula identifica división y ciclo lectivo y vincula los datos académicos. Los informes se calculan para el ciclo seleccionado.
- **Bloques y programa.** Ciclo Básico para 1.º y 2.º. Orientado para 3.º, 4.º y 5.º. Preceptoría y los roles superiores autorizados configuran varios bloques por ciclo formativo y cuatrimestre. CO3 y CO4 son ejemplos de códigos. La proyección inicial permite comparar temas previstos, trabajados y agregados durante la cursada.
- **Libro de aula.** **Fecha → Clase (número) → Duración → Bloque de contenidos → Unidad → Temas → Actividad realizada → Firma → Observaciones**. Al registrar lo trabajado se eligen saberes del catálogo y se los vincula con esa clase.
- **Asistencia.** Preceptoría puede editarla. Estados de referencia **Presente**, **Ausente**, **Justificado** e **Intercambio**. Se propuso conservar el historial de cambios.
- **Matriz de evaluación.** Las notas de Moodle o planillas se importan con vista previa y mapeo. El docente puede editar números, letras y comentarios. Cada celda registra por saber **Apropiado**, **Pendiente** o **Sin evaluar**. No entrega e Incompleto equivalen a ENC al calificar y conservan su detalle original.
- **Acreditación.** Una evidencia posterior confirmada puede acreditar el mismo nodal. La fecha de evaluación define la secuencia y la celda anterior queda en el historial. Para saberes distintos, la jerarquía numérica opera dentro de una unidad y la de letras parte de la confirmación de una unidad completa, con la cobertura configurada.
- **Persistencia.** PostgreSQL para el piloto, JSONB para la vista previa de programas importados y almacenamiento de archivos para los originales.

## Cierres e informes

| Corte | Formato |
| --- | --- |
| 1 · Primer informe conceptual | **B, MB, O o ENC**. Edición a cargo de Jefatura de Preceptoría. |
| 2 y 4 · Cierres de cuatrimestre | **7, 8, 9 o 10**, con opciones habilitadas por Preceptoría como **ENC** o **Ausente**. |
| 3 · Tercer informe | Valoración editable a criterio docente. |

Equivalencias al cierre: **B = 7**, **MB = 8 o 9** a criterio docente, **O = 10**, **ENC = 6 o menos**. El formulario lista saberes apropiados y saberes que el alumno debe acreditar, agrupados por bloque y unidad. El informe publicado conserva su estado al momento del corte.

## Punto de retomada

1. Definir quién puede editar el programa común entre divisiones y si cada docente puede incorporar contenido propio de su división.
2. Definir si un saber creado desde Libro de aula o Registros queda disponible al guardar o pasa por revisión en Configuración de materias.
3. Definir si se puede vincular un mismo saber a varios temas con un único estado de acreditación por alumno.
4. Confirmar si el docente carga la asistencia inicial, qué significa Intercambio y cómo se computa en el porcentaje.
5. Precisar si la jerarquía por letras puede acreditar unidades de otro bloque o cuatrimestre del mismo programa.
6. Revisar el modelo de planilla de cierre cuando lo comparta el usuario y mapear sus columnas al DER.

[DER de Computación actualizado](https://chatgpt.com/library?file_id=libfile_940052ff62288191b39e428429e45795&account_id=personal)
