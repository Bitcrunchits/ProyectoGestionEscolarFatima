# Preceptoría completa y edición del docente

Correcciones de la ronda de prueba del usuario + pantalla de asignaciones de Preceptoría.

## Specs

- S1: Tabla de bloques (Preceptoría) con botones de **editar y eliminar habilitados** (PATCH/DELETE existentes en la API; 409 verbatim cuando está en uso).
- S2: Mock institucional: 4 materias nuevas — **biología, ciencia de la tierra 1, matemáticas 1, filosofía** — con sus áreas (Ciencias Naturales / Matemática / Humanidades), en el ciclo activo; la ASIGNACIÓN de cada materia a un docente la hace el preceptor desde la pantalla (no se siembra asignada).
- S3: Pantalla de **Asignaciones** del preceptor (o jefe, cuando exista el rol): crear comisión (materia + división + docente) → comisión + asignación docente; y asignar **horario** (día, hora inicio, duración) por comisión. Requiere API nueva: GET /usuarios?rol=DOCENTE (preceptoría/admin), CRUD de bloques-horario y asignaciones horarias (Preceptoría/Admin; la regla misma-división ya está forzada por las FKs compuestas de la migración 0000).
- S4: Docente — **edición habilitada en todo lo que crea**: unidades y temas con botones editar/eliminar (API PATCH/DELETE ya existen), además del inline edit de saberes existente.
- S5: El form de crear unidad **no preselecciona bloque** automáticamente (bloque obligatorio pero elegible, decisión del usuario).
- S6: Vista web de **propuestas de saber** (pendientes del programa + resolver: vincular/crear) en Configuración de materias — backend ya existe desde saberes-y-trayectoria T3.

## Tasks

- T1: Backend horarios/usuarios. **Commit a7a99ac.**
- T2: Mock seed idempotente. **Commit a7a99ac.**
- T3: Web completa. **Commit 6c7b8f8.**
- T4: Verificación e2e + commits. **Probes a-g del worker en verde (roles 401/403, 409 unicidades, 422 bloque de otra división con mensaje amigable, seed idempotente ×2, comisión Biología+docente creada via proxy, unidad form sin preselección verificada en código, PATCH unidades/temas, propuestas resueltas via web-flow).**

## Log

- L1 (29/12/2026): Usuario (verbatim): "en perfil preceptor: 1) en las tablas creadas de bloques deberiamos habilitar los botones de editar etc. EL prece o jefe preceptor asigna materias a los profesores genera un mock de 4 materias biologia, ciencia de la tierra 1 y matematicas 1, filosofia como materias para que prece los asigne al docente son mateirias alli deberia poder asignar los cursos y los horarios. Luego en perfil de profesor los bloqueas de CO1 o CO2 debe ser todo flexible eso lo agregan los docente en configuracion de materia, no debe aparecer automaticamente cuando creo una unidad. En todo lo que crea el docente hay que habilitar la edicion de unidades temas etc. todo."
- L2 (29/12/2026): Decisiones del usuario: bloque obligatorio pero elegible (sin preselección); nota de evaluación NUNCA toca saberes automáticamente (tags siempre manuales — registra en la feature registros-matriz).
- L3 (29/12/2026): Feature completa. Datos dejados: áreas 4-6, materias 3-6 (Biología, Ciencia de la Tierra 1, Matemáticas 1, Filosofía), comisión 5 (Biología·división 1) asignada al docente 201, bloque_horario 6-8, asignacion_horaria 4, propuestas 3-4 incorporadas (S0009). Nota: secuencias de bloque_horario/asignacion_horaria auto-curadas tras filas legacy con ids explícitos (posible 409 one-shot en DB restauradas de esas filas).
