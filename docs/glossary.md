---
title: Glosario del dominio
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# Glosario

Términos del dominio tal como los define [DER_Computacion.md](../DER_Computacion.md). Las
secciones con § remiten a ese documento; ver también
[c4-context](architecture/c4-context.md) y [c4-containers](architecture/c4-containers.md).
La columna *En código* queda en TBD hasta que exista código.

Otras fuentes citadas: la [Estructura organizativa confirmada (v9)](../doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md) (L = línea), el [Estado del proyecto](../doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md) y el Diseño funcional en su extracción de texto (`/tmp/diseno_funcional.txt`, L = línea).

| Término | Significado | No confundir con | En código |
|---|---|---|---|
| Legajo académico | Reúne todas las matrículas y la trayectoria de un alumno en la institución. Se propone uno por **alumno + institución**, creado con la primera matriculación; al pasar de año la nueva matrícula se agrega al mismo legajo (§1). | Matrícula (es un tramo del legajo en una división y ciclo lectivo) | TBD |
| Matrícula | Vincula un legajo con una división de un ciclo lectivo. Sus fechas de vigencia permiten saber en qué división cursaba el alumno en una fecha; si cambia de división durante el año se conservan ambos tramos (§1). | Legajo; inscripción a una materia | TBD |
| Comisión | Identifica una **materia dictada en una división** (materia + división). Una matrícula en 1.1 · 2027 se usa en Computación y en las demás materias de 1.1; en cada materia cambian clases, notas y saberes (§2, introducción). | Curso, división | TBD |
| Ciclo lectivo | Período anual que la institución abre y que organiza turnos, bloques de contenido y cortes de informe (§2, §5, §7). La división determina el ciclo lectivo de una matrícula (§1). | Ciclo formativo | TBD |
| Ciclo formativo | Agrupa cursos dentro de un turno (§2). Según la organización definida, el **Ciclo Básico** comprende 1.º y 2.º y el **Ciclo Orientado** comprende 3.º, 4.º y 5.º (§2). | Ciclo lectivo | TBD |
| Curso | Representa el año de cursado, por ejemplo 1.º. Se divide en divisiones (§2). | División; comisión | TBD |
| División | Subdivisión de un curso que reúne matrículas, ofrece bloques horarios, anota días sin clase y en la que se dictan las comisiones (§1, §2, §3). Ejemplo de nomenclatura: 1.1 · 2027 (§1). | Curso; comisión | TBD |
| Turno | Agrupa ciclos formativos dentro de un ciclo lectivo (§2). El legajo muestra el turno junto al curso y la división de cada matrícula (§1). | Ciclo formativo | TBD |
| Administrador | Rol técnico-administrativo del piloto: crea el ciclo lectivo, los turnos, los ciclos formativos, los cursos y las divisiones, y configura el catálogo de áreas y espacios curriculares (Estructura v9, L27; [ADR 0009](adr/0009-pilot-minimal-roles.md)). | Preceptoría (vincula materias con divisiones, asigna docentes y registra matrículas) | TBD |
| Bloque horario | Franja que ofrece la división: día de la semana, hora de inicio y duración configurable (§3). | Asignación horaria (la comisión que ocupa el bloque); bloque de contenido | TBD |
| Clase | Sesión del libro de aula para toda la comisión (por ejemplo, Computación de 1.1 en 2027). Guarda fecha, número de clase, duración efectiva, bloque de contenidos, unidad, temas, nombre de la actividad realizada, docente que la dictó, firma y observaciones. Se guarda una vez y se vincula a cada matrícula de la nómina a través de la asistencia individual (§3). | Asistencia (un registro por matrícula); día sin clase | TBD |
| Asistencia | Estado por clase y matrícula, con motivo, medio y fecha de la justificación cuando corresponde. Se guarda una por matrícula + clase (§1, §3). El catálogo se siembra con **seis estados** —Presente, Ausente, Llegada tarde, Ausente justificado, Ausente injustificado e Intercambio— y admite estados adicionales (§3; [ADR 0007](adr/0007-attendance-states-seed.md)). Cómputo: Ausente justificado **no** cuenta como falta; Ausente injustificado e Intercambio sí, e Intercambio se muestra desglosado en los cierres (§3, §7); el cómputo de Llegada tarde está pendiente ([ADR 0007](adr/0007-attendance-states-seed.md)). | Clase; día sin clase | TBD |
| Llegada tarde | Estado del catálogo de asistencia (Diseño funcional, L140). Su cómputo como falta está pendiente, y también si el porcentaje se calcula por clases o por minutos (Diseño funcional, L141; [ADR 0007](adr/0007-attendance-states-seed.md)). | Presente; Ausente | TBD |
| Ausente justificado | Estado de asistencia para una inasistencia con justificación (motivo, medio y fecha del respaldo; Diseño funcional, L140). **No** cuenta como falta por decisión del usuario (2026-12-15) y resuelve el pendiente del DER §3 sobre **Justificado** ([ADR 0007](adr/0007-attendance-states-seed.md)). | Ausente injustificado; Ausente (estado previo a la justificación, Estructura v9) | TBD |
| Ausente injustificado | Estado de asistencia para una inasistencia sin justificación; **sí** cuenta como falta por decisión del usuario (2026-12-15) ([ADR 0007](adr/0007-attendance-states-seed.md)). | Ausente (estado previo a la justificación, Estructura v9); Ausente justificado | TBD |
| Columna de nota | Columna de la matriz de evaluación con identificador estable: describe el encabezado, el tipo de dato y, cuando corresponde, la escala y el período. Agrupa las celdas de una columna y se vincula a los saberes que evalúa (`COLUMNA_SABER`) (§4). | Registro de nota (el valor de un alumno en esa columna) | TBD |
| Registro de nota | Valor de origen para una **matrícula + columna de nota**, con el tipo identificado: número, valoración textual, estado de entrega o valor ausente. Se guarda un valor vigente por matrícula + columna y cada corrección conserva una revisión del dato anterior. `No entrega` e `Incompleto` equivalen a ENC al calificar (§1, §4). | Columna de nota; evidencia de saber | TBD |
| Lote de importación | Conserva el origen, el archivo y la fecha de una importación de notas (CSV, XLSX u ODS) y documenta el origen de los registros de nota. La vista previa y el mapeo pueden guardarse en JSONB; una importación fallida queda disponible para revisión (§4, *Persistencia propuesta para el piloto*). | Programa importado; versión del programa | TBD |
| Programa anual | Programa de una materia para un **año de cursado** dentro del ciclo lectivo, **compartido** por las divisiones de ese año (por ejemplo Computación de 1.º para 1.1, 1.2 y 1.3), con casillas de avance por división (Estructura v9, L74-L78; [ADR 0011](adr/0011-shared-annual-program.md)). La proyección inicial importada o creada al inicio del año queda como referencia para comparar lo ejecutado (§5, §6). | Programa ejecutado (se genera desde las clases registradas) | TBD |
| Programa bloque | Vincula el programa con un bloque de contenido habilitado para su ciclo lectivo y ciclo formativo; agrupa las unidades del programa y contextualiza clases (`PROGRAMA_BLOQUE`) (§5). El DER §5 (L173) lo vincula al programa de «una materia y división»; con el programa compartido de [ADR 0011](adr/0011-shared-annual-program.md) cuelga del programa de materia + año. | Bloque horario; bloque de contenido a secas | TBD |
| Unidad | Agrupa temas dentro de un programa bloque. Puede llevar una **letra de jerarquía** opcional: cuando el docente acredita una unidad completa y se configuró cobertura, puede acreditar unidades de letras posteriores dentro del alcance definido (§5, §6). | Tema; bloque de contenido | TBD |
| Tema | Contenido del programa que pertenece a una unidad. El libro de aula lo registra como etiqueta y puede crear temas incorporados durante la cursada, con alcance para esa comisión. Se vincula a saberes mediante `TEMA_SABER` (§3, §5, §6). | Saber; unidad | TBD |
| Saber | Aprendizaje que se espera demostrar; conserva un identificador estable para reutilizarlo en pantallas e importaciones y puede vincularse a varios temas (`TEMA_SABER`). Se registra un solo estado de acreditación por alumno y comisión, visible desde cualquiera de esos temas (§5, §6). | Tema; propuesta de saber | TBD |
| Saber nodal mínimo | Marca del mismo saber en el catálogo del programa. Los nodales mínimos forman el núcleo requerido de acreditación y son la referencia para acreditar en los informes (§5, §6, §7). | Saber requerido de un corte (relación `SABER_REQUERIDO_CORTE`) | TBD |
| Seguimiento de saber | Estado de acreditación de un saber para un alumno, identificado por **matrícula + saber de la comisión** (`COMISION_SABER`). Guarda un único estado vigente por matrícula y comisión y se documenta con evidencias (§4, §6, §7). | Evidencia de saber; avance de tema | TBD |
| Evidencia de saber | Estado individual (Apropiado, Pendiente o Sin evaluar), fecha y origen que documenta un seguimiento. Cuando surge de una celda queda vinculada a la matrícula del registro de nota y al saber de esa columna; también puede ser una observación pedagógica individual anotada en una clase (§4, §6). | Seguimiento de saber | TBD |
| Informe de trayectoria | Informe por **matrícula + comisión + corte**. Guarda tipo de informe, estado, valoración o nota, comentarios, docente y fecha de cierre; al publicar conserva las etiquetas y su estado en ese momento. Los cuatro informes del DER son: primer informe conceptual (B, MB, O, ENC), nota parcial de cierre del primer cuatrimestre, tercer informe y cierre de trayectoria anual (§7). | Seguimiento de saber; boletín (no definido en el DER) | TBD |
| Corte de informe | Instancia de cierre definida por el ciclo lectivo que organiza los informes de trayectoria. `SABER_REQUERIDO_CORTE` guarda qué nodales mínimos de la comisión se exigen en cada corte numérico (§7). | Cuatrimestre (el corte es la instancia de informe) | TBD |
| ENC | "En curso". En el primer informe conceptual es una de las valoraciones posibles (B, MB, O, ENC); en la matriz, `No entrega` e `Incompleto` equivalen a ENC al calificar; al cerrar el cuatrimestre, ENC representa 6 o menos (§4, §7). | Ausente (opción de cierre habilitada por Preceptoría) | TBD |
| Convivencia | Módulo de observaciones de comportamiento. En el piloto cada observación se registra por matrícula y comisión, puede vincularse a una clase y conserva autor, hecho e intervención; el acceso se filtra por rol, asignación docente, división de Preceptoría o área (§7, §8). | Seguimiento de saber; derivación (evolución posterior del módulo) | TBD |
| Propuesta de saber | `PROPUESTA_SABER` pertenece al programa de la materia (el DER §5 la ata a la división; con el programa compartido de [ADR 0011](adr/0011-shared-annual-program.md) pertenece al programa de materia + año) y conserva el texto propuesto, el tema, el autor, el origen (Libro de aula o Registros) y el estado de revisión. Queda pendiente hasta su revisión en Configuración de materias; si se incorpora al catálogo guarda el vínculo con el saber definitivo (§5). | Saber (ya confirmado en el catálogo) | TBD |

> Inferred: el modelo de datos pasa de un programa por división a un programa por materia + año con activación y marcas por división y avance por comisión, porque una unidad o tema agregado al programa compartido se ve en todas sus divisiones (consecuencia de [ADR 0011](adr/0011-shared-annual-program.md)).

**Redacción histórica del DER §5:** «Cada materia tiene un programa propio para cada división y ciclo lectivo». Esa frase queda **superada** por [ADR 0011](adr/0011-shared-annual-program.md); el DER no se edita y la superación se registra en ese ADR.

## Términos complementarios del DER

| Término | Significado | Sección |
|---|---|---|
| Bloque de contenido | Bloque configurado por Preceptoría con nombre, código, ciclo lectivo, ciclo formativo y cuatrimestre (por ejemplo `CO3`, `CO4`); se aplica a los programas mediante `PROGRAMA_BLOQUE`. | §5 |
| Día sin clase | Fecha y motivo asentados por Preceptoría. | §3 |
| Área / Materia | La institución organiza áreas que agrupan materias; una materia se dicta en comisiones. | §2 |
| Asignación docente | Vínculo entre un usuario y una comisión; alimenta la pantalla **Mis materias**. | §2 |

## Mapa mínimo del vocabulario

Subconjunto de las relaciones del DER: alumno–legajo–matrícula–comisión, la evidencia de
un saber y el informe de trayectoria.

```mermaid
erDiagram
    direction LR
    LEGAJO ||--o{ MATRICULA : "reúne"
    DIVISION ||--o{ MATRICULA : "reúne"
    DIVISION ||--o{ COMISION : "cursa"
    COMISION ||--o{ CLASE : "registra"
    MATRICULA ||--o{ ASISTENCIA : "registra"
    CLASE ||--o{ ASISTENCIA : "toma lista"
    COMISION ||--o{ COLUMNA_NOTA : "define"
    COLUMNA_NOTA ||--o{ REGISTRO_NOTA : "ordena"
    MATRICULA ||--o{ REGISTRO_NOTA : "recibe"
    SABER ||--o{ COMISION_SABER : "se aplica"
    COMISION ||--o{ COMISION_SABER : "confirma"
    COMISION_SABER ||--o{ SEGUIMIENTO_SABER : "se evalúa"
    MATRICULA ||--o{ SEGUIMIENTO_SABER : "acredita"
    SEGUIMIENTO_SABER ||--o{ EVIDENCIA_SABER : "documenta"
    REGISTRO_NOTA |o--o{ EVIDENCIA_SABER : "respalda"
    CORTE_INFORME ||--o{ INFORME_TRAYECTORIA : "organiza"
    MATRICULA ||--o{ INFORME_TRAYECTORIA : "identifica alumno"
    COMISION ||--o{ INFORME_TRAYECTORIA : "identifica materia"
```

## Open questions

- Nombre de las tablas y de los tipos del dominio expuestos por la API: TBD (owner: equipo de backend), según el esquema de [ADR 0004](adr/0004-postgresql-drizzle-persistence.md).
