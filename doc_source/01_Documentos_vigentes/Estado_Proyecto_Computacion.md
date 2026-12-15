# Estado del proyecto de Computación

**Corte de trabajo** · 2 de diciembre de 2026  
**Estado** · Diseño del piloto. Se definieron programas por división, revisión de propuestas de saberes y asistencia por docente al cierre de cada cuatrimestre.

## Pantallas y catálogo

| Pantalla | Función |
| --- | --- |
| **Configuración de materias** | Se abre desde todas las pantallas. Se crea o importa un programa propio por materia, división y ciclo lectivo, y se ajusta durante el año. La organización es **Bloque de contenidos → Unidad → Tema → Saber**. Nodal mínimo es una marca del mismo saber. La letra de unidad y el nivel numérico de tema o saber son opcionales. |
| **Curso** | Reúne los alumnos de una materia y división. **Libro de aula**, **Asistencia** y **Registros** son accesos al mismo nivel. |
| **Registros** | Dentro de Curso. Una fila por alumno y una columna por evaluación, práctico u oral. La matriz se puede crear, importar y ajustar. Sus etiquetas usan el catálogo de Configuración de materias. |
| **Informes** | Acceso previsto para más adelante dentro de Curso. Los cierres y formularios por alumno ya tienen reglas definidas en el DER. |

**Catálogo y propuestas.** El Libro de aula y Registros seleccionan saberes del catálogo de esa materia y división. Los nuevos saberes que se sugieren desde esas pantallas quedan como propuestas en Configuración, donde se puede vincular un saber existente o dar de alta uno nuevo. Un saber se puede vincular a varios temas con un único estado de acreditación por alumno y comisión. Para los cambios del catálogo se propone conservar el historial de las definiciones usadas.

## Reglas de trabajo

- **Legajo y matrícula.** Un legajo por alumno e institución. La matrícula identifica división y ciclo lectivo y vincula los datos académicos. Los informes se calculan para el ciclo seleccionado.
- **Bloques y programa.** Ciclo Básico para 1.º y 2.º. Orientado para 3.º, 4.º y 5.º. Preceptoría y los roles superiores autorizados configuran varios bloques por ciclo formativo y cuatrimestre. CO3 y CO4 son ejemplos de códigos. La proyección inicial permite comparar temas previstos, trabajados y agregados durante la cursada.
- **Libro de aula.** **Fecha → Clase (número) → Duración → Bloque de contenidos → Unidad → Temas → Actividad realizada → Firma → Observaciones**. Al registrar lo trabajado se eligen saberes del catálogo y se los vincula con esa clase.
- **Asistencia.** Cada docente registra la de las clases que dicta. Preceptoría puede corregirla. Estados de referencia **Presente**, **Ausente**, **Justificado** e **Intercambio**. Intercambio indica que el alumno está en otro país por un intercambio cultural. Cuenta como falta para el porcentaje general y se muestra desglosado.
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

Al final de ambos cierres cuatrimestrales se muestran, por docente y comisión, la cantidad de clases dadas, el número y porcentaje de asistencias, el total de faltas y el desglose de Intercambio. Estos datos acompañan la apropiación de saberes en la decisión de acreditación.

## Punto de retomada

1. Precisar si la jerarquía por letras puede acreditar unidades de otro bloque o cuatrimestre del mismo programa.
2. Definir cómo entran **Justificado** y otros estados de asistencia en el porcentaje.
3. Revisar el modelo de planilla de cierre cuando lo comparta el usuario y mapear sus columnas al DER, incluido el resumen de asistencia por docente y cuatrimestre.

[DER de Computación actualizado](https://chatgpt.com/library?file_id=libfile_940052ff62288191b39e428429e45795&account_id=personal)
