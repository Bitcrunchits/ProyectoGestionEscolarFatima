---
title: Contexto del sistema (C4 nivel 1)
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# Contexto del sistema (C4 nivel 1)

Sistema de gestión escolar para la **institución** que corre el piloto del **módulo de
Computación**: legajo académico, matrículas, comisiones, libro de aula, asistencia, matriz
de evaluación con importación de notas (CSV, XLSX, ODS), programa proyectado y ejecutado,
saberes y nodales mínimos, informes de trayectoria y observaciones de convivencia
([DER_Computacion.md](../../DER_Computacion.md), *Alcance del piloto*).

```mermaid
flowchart LR
    docente(["Docente"])
    preceptoria(["Preceptoría"])
    admin(["Administrador"])

    subgraph etapa2["Etapa siguiente (fuera del piloto)"]
        jefatura(["Jefatura de Preceptoría"])
        secretaria(["Secretaría"])
        direccion(["Dirección / Vicedirección"])
    end

    subgraph sistema["Sistema de gestión escolar - módulo de Computación"]
        app["Aplicación de gestión escolar<br/><i>SPA web + API</i>"]
    end

    subgraph externos["Sistemas externos"]
        moodle["Moodle<br/><i>archivo exportado</i>"]
        planillas["Planillas CSV / XLSX / ODS"]
        archivos["Almacenamiento de archivos<br/><i>backend TBD</i>"]
        correo["Correo institucional"]
        psicopedagogico(["Equipo técnico psicopedagógico"])
    end

    docente -->|"Libro de aula, asistencia, matriz, ficha del alumno"| app
    preceptoria -->|"Asigna materias y docentes, registra matrículas, bloques y días sin clase; consulta y corrige asistencia"| app
    admin -->|"Crea ciclo lectivo, turnos, ciclos formativos, cursos, divisiones y áreas"| app

    app -->|"Lee notas exportadas"| moodle
    app -->|"Importa notas y programa inicial"| planillas
    app -->|"Guarda originales importados"| archivos
    app -.->|"prepara borrador de derivación"| correo
    correo -.->|"envío manual"| psicopedagogico
```

| Actor o sistema | Etapa | Rol | Integración | Owner |
|---|---|---|---|---|
| Docente | Piloto | Abre y firma la clase en el libro de aula, registra asistencia, edita la matriz de notas, valora saberes y cierra informes de trayectoria (§3, §4, §6, §7). Ve **Mis materias** según su asignación docente (§2). | Aplicación web | — |
| Preceptoría | Piloto | Vincula materias con divisiones, asigna docentes por materia, curso y división de todos los turnos y registra matrículas ([Estructura v9](../../doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md) L31-L33; §2); consulta la asistencia de sus divisiones asignadas y la corrige solo dentro de una ventana autorizada por Jefatura de Preceptoría ([ADR 0008](../adr/0008-preceptoria-attendance-correction-window.md); §3); asienta días sin clase (§3); configura bloques horarios (Diseño funcional L107) y crea bloques de contenido (§5). | Aplicación web | — |
| Administrador | Piloto | Crea el ciclo lectivo, los turnos, los ciclos formativos, los cursos y las divisiones, y configura el catálogo de áreas y espacios curriculares (Estructura v9 L27; [ADR 0009](../adr/0009-pilot-minimal-roles.md)). | Aplicación web | — |
| Jefatura de Preceptoría | Etapa siguiente | Edita el primer informe conceptual (§7); consulta los legajos académicos completos de su institución, incluidos los ciclos cerrados (§1); supervisa la asistencia, las faltas, las justificaciones y los libros de aula (Estructura v9 L53-L55); otorga la ventana de corrección de asistencia ([ADR 0008](../adr/0008-preceptoria-attendance-correction-window.md)). | Aplicación web; rol diferido en el piloto ([ADR 0009](../adr/0009-pilot-minimal-roles.md)) | — |
| Secretaría | Etapa siguiente | Consulta los legajos académicos completos de su institución, incluidos los ciclos cerrados (§1). | Aplicación web; rol diferido en el piloto ([ADR 0009](../adr/0009-pilot-minimal-roles.md)) | — |
| Dirección / Vicedirección | Etapa siguiente | Consulta los legajos académicos completos de su institución y el informe de rendimiento por ciclo lectivo explícito (§1). | Aplicación web; rol diferido en el piloto ([ADR 0009](../adr/0009-pilot-minimal-roles.md)) | — |
| Jefe de área | Etapa 2 (convivencia extendida) | Consulta las observaciones registradas en las materias del área de la que es referente (Estructura v9 L58-L60). | Aplicación web; rol diferido ([ADR 0009](../adr/0009-pilot-minimal-roles.md)) | — |
| Equipo técnico psicopedagógico | Piloto, solo por correo institucional | Recibe derivaciones del docente o de Preceptoría con motivo, apoyo solicitado y datos del alumno; en el piloto las recibe por correo institucional (Estructura v9 L62-L66). | Correo institucional: la aplicación prepara el borrador y el responsable lo envía (Estructura v9 L128); sin acceso a la aplicación en el piloto ([ADR 0009](../adr/0009-pilot-minimal-roles.md)) | — |
| Moodle | Piloto | Origen de calificaciones importadas a la matriz; los registros importados se validan igual que los demás (§1, §4). | **Solo archivo exportado** en el piloto, sin integración en línea (DER §4: "admitir CSV, XLSX y ODS con mapeo de columnas"; decisión de la segunda ronda, 2026-12-15) | — |
| Planillas CSV / XLSX / ODS | Piloto | Origen de la matriz de evaluación y del programa inicial; la vista previa permite elegir hoja, mapear cabeceras y resolver filas ambiguas (§4, §5). Destino de la exportación XLSX de las planillas de cierre ([ADR 0012](../adr/0012-reports-output-phases.md)). | Carga de archivo desde la aplicación web; descarga XLSX (Diseño funcional L96-L101) | — |
| Almacenamiento de archivos | Piloto | Guarda los archivos originales importados; PostgreSQL conserva su referencia (§ *Persistencia propuesta para el piloto*). | Backend TBD (owner: infraestructura) | TBD |
| Correo institucional | Piloto | Canal de las derivaciones al equipo psicopedagógico y de las comunicaciones a familias; la aplicación prepara el borrador con destinatario, asunto y texto editable y el responsable lo envía (Estructura v9 L128). | Borrador en la aplicación; envío manual | — |

> Inferred: la interacción de los actores del piloto es a través de la aplicación web
> descrita en el DER (*Pantallas y acceso propuestos*); los permisos por pantalla y por
> registro quedan pendientes (DER §8: "Queda pendiente detallar la matriz de permisos") y en
> el piloto se aplican con guardas de rol en código ([ADR 0009](../adr/0009-pilot-minimal-roles.md)).

## Alcance

- Dentro del piloto: **Computación por división y ciclo lectivo** — nómina de alumnos, libro de aula, asistencia, observaciones de comportamiento, importación de notas y del programa inicial, comparación con el programa ejecutado y los cuatro informes de trayectoria (*Alcance del piloto*). Los roles del piloto son Docente, Preceptoría y Administrador ([ADR 0009](../adr/0009-pilot-minimal-roles.md)).
- Fuera del piloto: publicación de actividades, recepción de entregas y editor avanzado de planillas (*Alcance del piloto*); multi-institución ([ADR 0005](../adr/0005-single-institution-scope.md)); la consulta del legajo académico por Jefatura de Preceptoría, Secretaría, Dirección y Vicedirección (§1), el jefe de área y el acceso del equipo psicopedagógico a la aplicación ([ADR 0009](../adr/0009-pilot-minimal-roles.md)).

## Open questions

- Matriz de roles y permisos por pantalla y por registro (DER §8; en el piloto se aplican guardas de rol en código, [ADR 0009](../adr/0009-pilot-minimal-roles.md)): TBD (owner: institución — Preceptoría y Dirección).
- Modelo de planilla de cierre de la institución (DER §7; Estado del proyecto, punto 3): TBD (owner: institución — el usuario la compartirá); los informes se entregan en tres fases ([ADR 0012](../adr/0012-reports-output-phases.md)).
- Backend de almacenamiento de archivos: TBD (owner: infraestructura).
- Quién otorga la ventana de corrección de asistencia en el piloto, sin el rol Jefatura de Preceptoría ([ADR 0008](../adr/0008-preceptoria-attendance-correction-window.md), [ADR 0009](../adr/0009-pilot-minimal-roles.md)): TBD (owner: institución).
- Quién edita el primer informe conceptual en el piloto (DER §7 lo asigna a Jefatura de Preceptoría; [ADR 0009](../adr/0009-pilot-minimal-roles.md)): TBD (owner: institución).
