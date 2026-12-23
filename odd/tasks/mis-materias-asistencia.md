# Mis materias, curso y asistencia

Primera columna vertical del piloto: el docente entra, ve sus materias, abre su curso, crea una clase y toma asistencia. DER §1-§3.

## Specs

- S1: CRUD de estructura para Administrador/Preceptoría (ADR 0009/0010): ciclos-lectivos, turnos, ciclos-formativos, cursos, divisiones, areas, materias, comisiones, asignaciones-docente. zod en todo DTO, RFC 9457, escritura con @Roles(ADMIN, PRECEPTORIA), lectura para autenticados; unicidad violada → 409 (p. ej. comisión materia+división, inv. 9).
- S2: Alumnos y matrículas (ADR 0010: alta manual por Preceptoría): POST /alumnos crea alumno + legajo + matrícula (división y vigencia) en una transacción (DER §1: legajo por alumno+institución); GET /divisiones/:id/nomina con matrículas vigentes a fecha de hoy + búsqueda por nombre o apellido (DER §1). Auditoría del alta (ADR 0016).
- S3: GET /me/materias — comisiones del docente autenticado vía asignacion_docente (DER §2: alimenta "Mis materias"); el docente solo ve lo suyo (check de recurso en servicio, ADR 0015).
- S4: Clases y asistencia (DER §3, alcance de esta columna): POST /comisiones/:id/clases (número siguiente propuesto por servicio — unicidad comisión+número; fecha, duración efectiva, actividad realizada, observaciones; firma opcional al crear); GET /comisiones/:id/clases (libro de aula del slice); POST /clases/:id/asistencia en batch por matrícula con estado del catálogo sembrado (ADR 0007), validando: matrícula pertenece a la división de la comisión (inv. 7), unicidad matrícula+clase (inv. 2), estado existente. Corrección/edición de asistencia de clase propia por el docente; lectura por Preceptoría; toda corrección guarda autor/fecha/estado anterior (ADR 0008) y queda en audit_log.
- S5: Listas con paginación offset cuando la colección puede crecer (nóminas, alumnos) — { data, meta } según ADR 0014.
- S6: Web docente: /materias (mis materias desde /me/materias), /comisiones/:id (Curso: nómina + lista de clases + abrir clase), tomar asistencia (grilla con los 6 estados, guardar batch, firmar). El docente solo puede abrir comisiones de sus asignaciones (403 si no).
- S7: Scope explícito del slice: el vínculo de la clase con programa/bloques/saberes (DER §3 completo) queda para la feature de programa/saberes; convivencia (observaciones) para su feature.

## Tasks

- T1: S1 — módulo estructura. **Commit 389310c.**
- T2: S2 — alumnos + nómina. **Commit 60ff63f.**
- T3: S3, S4 — me/materias, clases y asistencia. **Commit 9d12b42.**
- T4: S6 — web flujo docente. **Commit ea10e9c.**
- T5: Verificación e2e + commits. **Verificado: probes a-i del worker + e2e del coordinador por proxy (login docente, catálogo estados, me/materias, SPA shells).**

## Log

- L1 (17/12/2026): Usuario: "dale" — arranque de la columna vertical acordada al cerrar auth.
- L2 (23/12/2026): Feature completa. Evidencia: probes a-i worker (CRUD roles, 409 unicidades, alta transaccional de alumnos con auditoría, mis materias filtrado por JWT, 403 comisión ajena, número de clase auto, asistencia batch con inv. 2/7 + corrección auditada con estado_anterior, lectura preceptoría, 400 con detalle por campo, typecheck 0) + e2e coordinador por proxy Vite. Gap reportado por el worker y cerrado inline: GET /estados-asistencia (catálogo real en lugar de constante hardcodeada; verificado con 401 sin sesión). Notas: secuencias de tablas avanzadas con setval por filas preexistentes con ids explícitos; datos de prueba útiles quedaron en la DB (docente dni 201/docente-clave-2026, comisión 3 con clases y asistencia); nómina tope pageSize 100 aceptable para el piloto; pantallas de administración (web) quedan como feature siguiente junto con el libro de aula completo (programa/saberes).
