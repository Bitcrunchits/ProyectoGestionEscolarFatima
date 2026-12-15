# Estado del proyecto de Computación

**Corte de trabajo** · 27 de noviembre de 2026  
**Estado** · Diseño del piloto confirmado por el usuario hasta la incorporación del bloque de contenidos en el libro de clase.

## Decisiones para retomar

| Área | Decisión |
| --- | --- |
| Legajo y matrícula | Un legajo por alumno e institución. El legajo reúne las matrículas por ciclo lectivo. La matrícula vincula los registros académicos de cada alumno con su división y permite conservar el historial de traslados. Los informes se calculan para el ciclo seleccionado. |
| Organización | Ciclo Básico para 1.º y 2.º. Ciclo Orientado para 3.º, 4.º y 5.º. Preceptoría y los roles superiores autorizados configuran varios bloques de contenidos por ciclo formativo y cuatrimestre. CO3 y CO4 son ejemplos de códigos configurables. |
| Libro de clase | Cada sesión pertenece a una materia y división. Se elige **Bloque de contenidos → Unidad → Temas**. Los temas quedan como etiquetas y se puede agregar un tema desde el desplegable. La clase guarda esos vínculos, el nombre de la actividad realizada, las observaciones y la firma docente. La asistencia vincula la clase con cada matrícula vigente. |
| Programa | Se importa y conserva la proyección inicial. El programa ejecutado surge de las clases registradas. La comparación muestra los temas previstos trabajados, los pendientes y los agregados durante la cursada. |
| Notas y ficha | Importación desde Moodle o planillas mediante vista previa, reconocimiento del alumno y mapeo de columnas. Se propusieron CSV, XLSX y ODS. La planilla incrustada abre una ficha por alumno con sus notas, asistencia, comportamiento y saberes. El módulo propio de actividades y entregas queda para una etapa posterior. |
| Saberes | El libro de clase aporta sugerencias. El docente confirma los saberes, distingue los nodales mínimos y registra por matrícula cuáles están apropiados o no apropiados. Los cambios guardan fecha y evidencia. Cada informe publicado conserva el estado al momento del corte. |
| Persistencia | Propuesta para el piloto con PostgreSQL como base principal, JSONB para la vista previa del programa importado y almacenamiento de archivos para los originales. El programa confirmado y sus vínculos se guardan en tablas. |

## Cuatro informes de trayectoria

| Corte | Informe | Escala |
| --- | --- | --- |
| 1 | Primer conceptual | En curso, Bien, Muy bien u Óptimo. |
| 2 | Nota parcial | 7 a 10 o En curso. |
| 3 | Tercer informe conceptual | En curso, Bien, Muy bien u Óptimo. |
| 4 | Cierre de trayectoria anual | 7 a 10 o En curso, con comentario de cierre. |

Los informes incorporan los saberes adeudados cuando corresponde. La regla propuesta vincula la acreditación con los nodales mínimos exigidos para el corte. Las planillas de cierre agrupan unidades, temas y saberes por código y nombre de bloque.

## Punto de retomada

Queda pendiente el **modelo de planilla de cierre** que compartirá el usuario. Con ese material se podrán definir sus columnas, orden y agrupaciones, y vincular cada campo con los datos ya previstos en el DER.

[DER de Computación confirmado](https://chatgpt.com/library?file_id=libfile_940052ff62288191b39e428429e45795&account_id=personal)
