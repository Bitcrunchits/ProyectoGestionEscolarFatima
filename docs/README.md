---
title: Gestión escolar — módulo de Computación · documentación
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
  - doc_source/01_Documentos_vigentes/Estado_Proyecto_Computacion.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# Gestión escolar — módulo de Computación · documentación

Documentación de arquitectura, escrita como código, de una aplicación de gestión escolar
que empieza su **piloto en el módulo de Computación** (legajo académico, matrículas,
comisiones, libro de aula, asistencia, matriz de evaluación con importación de notas,
programa proyectado vs ejecutado, saberes y nodales mínimos, informes de trayectoria y
observaciones de convivencia). La fuente funcional es
[DER_Computacion.md](../DER_Computacion.md).

## Estado

**Pre-código (greenfield).** Todavía no existe código, `package.json` ni configuraciones.
El repositorio tiene su commit base `954482d`, que contiene esta documentación y el material
de referencia (`DER_Computacion.md` y `doc_source/`). Todo lo que hay en `docs/` describe el
plan acordado, no una implementación.

Convenciones de esta etapa:

- Los 16 documentos llevan en el front matter `status: draft`, `owner: TBD` y
  `verified: 954482d` (el commit base de esta documentación): todavía no hay código contra el
  cual verificarlos.
- `sources` lista en cada documento las fuentes que cita su cuerpo — el DER y, según el
  documento, la estructura organizativa confirmada, el estado del proyecto, el mapa de
  fuentes y el diseño funcional —; no hay archivos de código que describir.
- El **estado de cada decisión** (`accepted`) está en el cuerpo de su ADR, no en el front
  matter: el front matter describe la frescura del documento.
- Lo deducido y no leído se marca con `> Inferred: …`; lo que falta decidir queda como
  `TBD (owner: …)` en la sección **Open questions** del documento que corresponde.

## Empezar por aquí

- [Glosario](glossary.md): los términos del dominio tal como los define el DER.
- [Contexto del sistema (C4 nivel 1)](architecture/c4-context.md): actores y sistemas externos.
- [Contenedores (C4 nivel 2)](architecture/c4-containers.md): SPA web, API NestJS sobre Bun, PostgreSQL, almacenamiento de archivos y estructura propuesta del monorepo.
- [Modelo de datos consolidado](architecture/data-model.md): el DER v9 traducido a diseño físico por dominio, con invarianzas, cómputos y convenciones del futuro schema Drizzle.
- La fuente funcional: [DER_Computacion.md](../DER_Computacion.md).

## Documentos

| Documento | Qué contiene |
|---|---|
| [glossary.md](glossary.md) | Glosario: términos del DER (legajo, matrícula, comisión, saber nodal mínimo, ENC, etc.), los seis estados de asistencia sembrados ([ADR 0007](adr/0007-attendance-states-seed.md)) y el programa anual compartido ([ADR 0011](adr/0011-shared-annual-program.md)), con un mapa mínimo de sus relaciones. |
| [architecture/c4-context.md](architecture/c4-context.md) | C4 nivel 1: los tres actores del piloto (Docente, Preceptoría, Administrador), los actores de la etapa siguiente (Jefatura de Preceptoría, Secretaría, Dirección/Vicedirección, jefe de área) y los sistemas externos (Moodle solo por archivo exportado, planillas CSV/XLSX/ODS, correo institucional, almacenamiento de archivos). |
| [architecture/c4-containers.md](architecture/c4-containers.md) | C4 nivel 2: contenedores, árbol propuesto del monorepo y módulos de dominio de la API. |

Aún no existen las demás secciones del árbol de `docs/` (features, security, operations,
api, architecture/deployment, architecture/nfr): no hay código que las sostenga.

## Decisiones (ADR)

| ADR | Estado | Decisión |
|---|---|---|
| [0001](adr/0001-monorepo-bun-workspaces.md) | accepted | Monorepo con Bun workspaces: `apps/web`, `apps/api` y `packages/*` para tipos y contratos compartidos. |
| [0002](adr/0002-react-19-vite-frontend.md) | accepted | Frontend React 19 + Vite + TypeScript estricto con TanStack Router, Query y Table para la matriz editable. |
| [0003](adr/0003-nestjs-modular-monolith-on-bun.md) | accepted | API NestJS (Express) sobre Bun, monolito modular con un módulo por dominio; OpenAPI; riesgo Bun con respaldo a Node. |
| [0004](adr/0004-postgresql-drizzle-persistence.md) | accepted | PostgreSQL como única fuente de verdad con Drizzle ORM y migraciones versionadas; JSONB solo para staging de importación. |
| [0005](adr/0005-single-institution-scope.md) | accepted | Una sola institución (single-tenant); `INSTITUCION` es entidad modelada con una fila y sin filtrado por tenant. |
| [0006](adr/0006-auth-cookie-session.md) | accepted | Autenticación con sesión de servidor en PostgreSQL entregada en cookie `httpOnly`, con revocación inmediata; no se usan JWT sin estado. |
| [0007](adr/0007-attendance-states-seed.md) | accepted | Catálogo de asistencia sembrado con seis estados; Ausente justificado no cuenta como falta, Ausente injustificado e Intercambio sí, Intercambio se desglosa en los cierres; cómputo de Llegada tarde abierto. |
| [0008](adr/0008-preceptoria-attendance-correction-window.md) | accepted | Preceptoría consulta siempre la asistencia y corrige solo dentro de una ventana autorizada por Jefatura de Preceptoría, con auditoría de autor, fecha y estado anterior. |
| [0009](adr/0009-pilot-minimal-roles.md) | accepted | Roles del piloto: Docente, Preceptoría y Administrador; legajos por Jefatura, Secretaría y Dirección a la etapa siguiente; jefe de área y psicopedagógico (solo correo institucional) en etapa 2; guardas de rol en código. |
| [0010](adr/0010-master-data-entry-crud.md) | accepted | Datos maestros por pantallas CRUD administrativas (Administrador y Preceptoría); sin CSV, importación ni seed para datos maestros en el piloto. |
| [0011](adr/0011-shared-annual-program.md) | accepted | Programa anual compartido por materia + año entre divisiones, con casillas de avance por división; supera la frase del DER §5 (el DER no se edita). |
| [0012](adr/0012-reports-output-phases.md) | accepted | Informes y planillas de cierre en tres fases: pantalla imprimible con CSS de impresión, XLSX de cierre y PDF en servidor cuando se valide el modelo de planilla de la institución. |
| [0013](adr/0013-pilot-docker-compose-deployment.md) | accepted | Despliegue del piloto con Docker Compose (API, web, PostgreSQL y backups offsite diarios); la migración a producción se formalizará en un ADR propio cuando el piloto esté validado. |
| [0014](adr/0014-api-backend-conventions.md) | accepted | Convenciones de API: versionado por URL /api/v1, REST plural, camelCase, zod, errores RFC 9457, paginación offset con meta, Scalar solo en dev, cliente tipado generado. |
| [0015](adr/0015-backend-security.md) | accepted | Seguridad del backend: sesión hasheada con cookie httpOnly/Secure/SameSite, bcryptjs con cambio forzado al primer login, CSRF en tres capas, throttler de login, guards por rol y recurso, Caddy con HTTPS interno desde el piloto, backups cifrados. |
| [0016](adr/0016-dni-jwt-refresh-bullmq.md) | accepted | Identidad y sesión: login por DNI único (email como recuperación), JWT de acceso 2 h + refresh revocable hasheado en base, Passport, alerta de vencimiento; BullMQ + Redis para jobs (importaciones, XLSX/PDF, correo futuro); AUDIT_LOG de trazabilidad. Supera parcialmente al ADR 0006. |
| [0017](adr/0017-programa-por-division-importacion.md) | accepted | Programa anual POR DIVISIÓN con importación opcional entre divisiones del mismo año (saberes nuevos S000x). **Supera al ADR 0011** (programa compartido por año) por decisión del usuario en la ronda de prueba. |

## Open questions agrupadas por owner

### Resueltas en la segunda ronda de decisiones (2026-12-15)

| Pregunta | Decisión |
|---|---|
| Cómputo de **Justificado** y de los estados de asistencia adicionales (DER §3; Estado del proyecto, pendiente #2) | [ADR 0007](adr/0007-attendance-states-seed.md): seis estados sembrados; Ausente justificado no cuenta como falta; el cómputo de Llegada tarde sigue abierto. |
| Roles del piloto y matriz de permisos (DER §8) | [ADR 0009](adr/0009-pilot-minimal-roles.md): Docente, Preceptoría y Administrador con guardas de rol en código; la matriz configurable queda diferida. |
| Carga inicial de datos maestros | [ADR 0010](adr/0010-master-data-entry-crud.md): pantallas CRUD administrativas, sin importación ni seed para datos maestros. |
| Corrección de asistencia por Preceptoría (Estructura v9 L47 vs DER §3) | [ADR 0008](adr/0008-preceptoria-attendance-correction-window.md): consulta siempre, corrección dentro de una ventana autorizada y auditada. |
| Salida de informes y planillas de cierre (DER §7) | [ADR 0012](adr/0012-reports-output-phases.md): tres fases —pantalla imprimible, XLSX de cierre, PDF en servidor—. |
| Programa por división (DER §5) | [ADR 0011](adr/0011-shared-annual-program.md): programa compartido por materia + año; supera el DER §5 sin editarlo. |
| Mecanismo de autenticación e identidad: JWT vs sesión | [ADR 0006](adr/0006-auth-cookie-session.md): sesión de servidor en PostgreSQL entregada en cookie `httpOnly`. |
| Importación desde Moodle solo por archivo exportado o también en línea | Solo archivo exportado en el piloto (DER §4; ver [c4-context](architecture/c4-context.md)). |

### Abiertas

| Owner | Pregunta | Dónde está registrada |
|---|---|---|
| Institución (Preceptoría y Dirección) | Matriz de roles y permisos por pantalla y por registro (DER §8); en el piloto se aplican guardas de rol en código | [ADR 0009](adr/0009-pilot-minimal-roles.md), [c4-containers](architecture/c4-containers.md) |
| Institución | Cómputo de **Llegada tarde** (si cuenta como falta) y fórmula del porcentaje, por clases o por minutos (Diseño funcional L141) | [ADR 0007](adr/0007-attendance-states-seed.md), [c4-containers](architecture/c4-containers.md) |
| Institución / Jefatura de Preceptoría | Ventana de corrección de asistencia: mecanismo exacto, longitud y quién la otorga en el piloto | [ADR 0008](adr/0008-preceptoria-attendance-correction-window.md) |
| Institución (usuario) | Modelo de planilla de cierre de la institución (el usuario la compartirá) y mapeo de columnas al DER (DER §7; Estado del proyecto, pendiente #3) | [ADR 0012](adr/0012-reports-output-phases.md), [c4-context](architecture/c4-context.md) |
| Backend | Expiración, renovación y atributos de la cookie de sesión, y protección CSRF | [ADR 0006](adr/0006-auth-cookie-session.md) |
| Backend | Recuperación de acceso de una cuenta (contraseña olvidada) | [ADR 0006](adr/0006-auth-cookie-session.md) |
| Institución | Quién edita el primer informe conceptual en el piloto (DER §7 lo asigna a Jefatura de Preceptoría, diferida) | [ADR 0009](adr/0009-pilot-minimal-roles.md) |
| Institución / equipo pedagógico | Alcance de la regla de letras: si cubre solo el mismo bloque o puede atravesar bloques y cuatrimestres del mismo programa (DER §6; Estado del proyecto, pendiente #1) | [DER_Computacion.md](../DER_Computacion.md) §6 |
| Backend y arquitectura | Expiración y renovación de sesiones, atributos de cookie y protección CSRF | [ADR 0006](adr/0006-auth-cookie-session.md) |
| Backend | Retención y limpieza de las vistas previas de importación en JSONB | [ADR 0004](adr/0004-postgresql-drizzle-persistence.md) |
| Backend | Mecanismo de siembra de la fila única de `INSTITUCION` | [ADR 0005](adr/0005-single-institution-scope.md) |
| Backend | Nombres de tablas y de tipos del dominio expuestos por la API | [glossary](glossary.md) |
| Backend | Librería de exportación XLSX en la API (Bun) y generador de PDF en servidor | [ADR 0012](adr/0012-reports-output-phases.md), [c4-containers](architecture/c4-containers.md) |
| Infraestructura | Destino de despliegue de web, api y PostgreSQL (proveedor, entornos, dominios) | [c4-containers](architecture/c4-containers.md) |
| Infraestructura | Backend de almacenamiento de archivos | [c4-context](architecture/c4-context.md), [ADR 0004](adr/0004-postgresql-drizzle-persistence.md) |
| Equipo de desarrollo | Estrategia de pruebas (unitarias, integración contra PostgreSQL, end-to-end de matriz e importación) | [c4-containers](architecture/c4-containers.md) |
| Equipo de desarrollo e infraestructura | CI: tareas y orden por aplicación en el monorepo | [c4-containers](architecture/c4-containers.md), [ADR 0001](adr/0001-monorepo-bun-workspaces.md) |
| Equipo de desarrollo | Herramienta y comando de generación del cliente tipado desde OpenAPI | [c4-containers](architecture/c4-containers.md), [ADR 0003](adr/0003-nestjs-modular-monolith-on-bun.md) |

## Convenciones de repositorio (Git)

- **Mensajes:** Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`), en español neutral o inglés, con cuerpo cuando el cambio lo merece.
- **Ramas:** cortas y temáticas — `feat/asistencia`, `fix/importacion-moodle`, `chore/setup-monorepo` — merge a `main` cuando la verificación pasa.
- **Tamaño:** commits en unidades revisables (~400 líneas cambiadas); pruebas y documentación junto al código que describen.
- **Versiones:** tags `v*` semver cuando se corta una entrega del piloto.

## Cómo se mantiene actualizada

Cada documento lista el código que describe (`sources`) y el commit en el que se verificó
por última vez (`verified`). Cuando exista código, se ejecuta el chequeo de documentación
(`docs-check`) para ver qué cambió desde la última verificación, y los documentos se ponen
al día en el mismo cambio que el código. Los diagramas son Mermaid en bloques cercados:
`flowchart` con subgrafos para C4 y `erDiagram` para relaciones.
