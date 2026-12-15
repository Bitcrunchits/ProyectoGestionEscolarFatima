---
title: Contenedores (C4 nivel 2)
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Diseno_funcional_Computacion.docx
verified: 954482d
status: draft
---

# Contenedores (C4 nivel 2)

Contenedores desplegables y almacenes de datos del sistema, y cómo se comunican. Las
decisiones de cada contenedor están en los ADR: [0001 monorepo](../adr/0001-monorepo-bun-workspaces.md),
[0002 frontend](../adr/0002-react-19-vite-frontend.md),
[0003 backend](../adr/0003-nestjs-modular-monolith-on-bun.md),
[0004 persistencia](../adr/0004-postgresql-drizzle-persistence.md),
[0005 alcance de una institución](../adr/0005-single-institution-scope.md),
[0006 sesión de servidor](../adr/0006-auth-cookie-session.md),
[0008 corrección de asistencia](../adr/0008-preceptoria-attendance-correction-window.md),
[0009 roles del piloto](../adr/0009-pilot-minimal-roles.md),
[0011 programa compartido](../adr/0011-shared-annual-program.md) y
[0012 salida de informes](../adr/0012-reports-output-phases.md).

```mermaid
flowchart LR
    usuario(["Docente, Preceptoría<br/>y Administrador<br/><i>roles del piloto (ADR 0009)</i>"])

    subgraph monorepo["Monorepo (Bun workspaces)"]
        web["apps/web<br/><i>SPA React 19 + Vite<br/>TanStack Router/Query/Table</i>"]
        api["apps/api<br/><i>NestJS (Express) sobre Bun<br/>monolito modular</i>"]
        shared["packages/*<br/><i>tipos de dominio<br/>y contratos compartidos</i>"]
    end

    db[("PostgreSQL<br/><i>fuente de verdad relacional<br/>Drizzle ORM + migraciones</i>")]

    subgraph externos["Externos al despliegue"]
        archivos[("Almacenamiento de archivos<br/><i>backend TBD</i>")]
        planillas["Archivos CSV / XLSX / ODS<br/>y exportes de Moodle"]
    end

    usuario -->|"HTTPS"| web
    web -->|"JSON/HTTPS<br/>cliente generado desde OpenAPI"| api
    web -.->|"tipos y contratos"| shared
    api -.->|"tipos y contratos"| shared
    api -->|"SQL (Drizzle)"| db
    api -->|"guarda originales y referencias"| archivos
    planillas -->|"carga en la vista previa"| web
```

| Contenedor | Tecnología | Responsabilidad | Código | Desplegado como |
|---|---|---|---|---|
| Aplicación web | React 19 + Vite + TypeScript estricto, TanStack Router, TanStack Query, TanStack Table | Pantallas del piloto: **Mis materias**, **Curso** (nómina, Libro de aula, Asistencia, Registros), **Configuración de materias**, **Informes** (DER, *Pantallas y acceso propuestos*); matriz de notas editable con vista previa de importación (§4). | `apps/web/` | TBD (owner: infraestructura) |
| API | NestJS con adaptador Express sobre Bun; OpenAPI con `@nestjs/swagger` | Reglas del dominio, validaciones cruzadas (§1), importación y staging (§4), informes y cierres (§7), autorización. Riesgo Bun y respaldo a Node en [ADR 0003](../adr/0003-nestjs-modular-monolith-on-bun.md). | `apps/api/` | TBD (owner: infraestructura) |
| Paquetes compartidos | TypeScript | Tipos de dominio y contratos consumidos por web y api (contenido exacto TBD, [ADR 0001](../adr/0001-monorepo-bun-workspaces.md)). | `packages/*` | — |
| Base de datos | PostgreSQL con Drizzle ORM y migraciones versionadas | Única fuente de verdad relacional; JSONB solo para staging de importación ([ADR 0004](../adr/0004-postgresql-drizzle-persistence.md)); guarda también las sesiones de usuario ([ADR 0006](../adr/0006-auth-cookie-session.md)). | Migraciones en `apps/api/` (ruta TBD) | TBD (owner: infraestructura) |
| Almacenamiento de archivos | TBD (owner: infraestructura) | Guarda los archivos originales importados; PostgreSQL conserva la referencia (DER, *Persistencia propuesta para el piloto*). | — | TBD (owner: infraestructura) |

> Inferred: los originales importados se guardan fuera de la base y se referencian desde
> ella porque el DER lo propone así (*Persistencia propuesta para el piloto*); qué servicio
> cumple ese rol no está decidido.

## Estructura propuesta del monorepo

> Inferred: el árbol de carpetas es una propuesta derivada de las decisiones de los ADR
> (monorepo con Bun workspaces, `apps/web`, `apps/api`, `packages/*`); todavía no existe
> código ni `package.json`.

```text
.
├── apps/
│   ├── web/                 # SPA React 19 + Vite (ADR 0002)
│   └── api/                 # NestJS sobre Bun (ADR 0003) + migraciones Drizzle (ADR 0004)
├── packages/                # tipos de dominio y contratos compartidos (ADR 0001)
├── docs/                    # esta documentación
└── DER_Computacion.md       # fuente funcional del piloto
```

## Módulos de dominio de la API

Monolito modular con un módulo por dominio ([ADR 0003](../adr/0003-nestjs-modular-monolith-on-bun.md)):

| Módulo | Responsabilidad | Sección del DER |
|---|---|---|
| `auth` | Autenticación con sesión de servidor en cookie `httpOnly` ([ADR 0006](../adr/0006-auth-cookie-session.md)) y autorización con guardas de rol en código para Docente, Preceptoría y Administrador ([ADR 0009](../adr/0009-pilot-minimal-roles.md)) | §8, *Consulta del legajo académico* |
| `legajo` / `académico` | Institución, ciclo lectivo, turno, ciclo formativo, curso, división, área, materia, comisión, asignación docente, legajo, matrícula | §1, §2 |
| `asistencia` | Bloque horario, asignación horaria, clase (libro de aula), día sin clase, catálogo de asistencia sembrado con seis estados ([ADR 0007](../adr/0007-attendance-states-seed.md)) y corrección de asistencia por Preceptoría dentro de una ventana autorizada y auditada ([ADR 0008](../adr/0008-preceptoria-attendance-correction-window.md)) | §3 |
| `evaluación` | Columna de nota, registro de nota, revisiones, importación CSV/XLSX/ODS y staging JSONB | §4 |
| `programa` / `saberes` | Programa anual compartido por materia + año ([ADR 0011](../adr/0011-shared-annual-program.md)), programa bloque, unidad, tema, saber, nodal mínimo, propuesta de saber, seguimiento, evidencia y origen del saber | §5, §6 |
| `convivencia` | Observaciones de comportamiento por matrícula y comisión | §8 |
| `informes` | Corte de informe, informe de trayectoria, formularios de cierre, resumen de asistencia por docente y comisión; salida en tres fases —pantalla imprimible, XLSX de cierre y PDF en servidor— ([ADR 0012](../adr/0012-reports-output-phases.md)) | §7 |

> Inferred: los nombres de los módulos son los dominios pedidos en la sesión de decisión;
> el reparto exacto de entidades entre `legajo` y `académico` y entre `programa` y
> `saberes` se decidirá al escribir el código.

## Open questions

- Matriz de roles y permisos (DER §8); en el piloto los permisos se aplican con guardas de rol en código ([ADR 0009](../adr/0009-pilot-minimal-roles.md)): TBD (owner: institución — Preceptoría y Dirección).
- Backend de almacenamiento de archivos: TBD (owner: infraestructura).
- Destino de despliegue de web, api y PostgreSQL (proveedor, entornos, dominios): TBD (owner: infraestructura).
- Estrategia de pruebas (unitarias, integración de API contra PostgreSQL, end-to-end de la matriz e importación): TBD (owner: equipo de desarrollo).
- CI (qué tareas corren por aplicación en el monorepo y en qué orden): TBD (owner: equipo de desarrollo e infraestructura).
- Cómputo de **Llegada tarde** y fórmula del porcentaje de asistencia, por clases o por minutos (Diseño funcional L141; [ADR 0007](../adr/0007-attendance-states-seed.md)): TBD (owner: institución — Preceptoría y Dirección).
- Alta y gestión de cuentas de usuario y expiración de sesiones ([ADR 0006](../adr/0006-auth-cookie-session.md)): TBD (owner: institución y equipo de backend).
- Librería de exportación XLSX en la API y generador de PDF en servidor ([ADR 0012](../adr/0012-reports-output-phases.md)): TBD (owner: equipo de backend).
