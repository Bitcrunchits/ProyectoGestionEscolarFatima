---
title: Identidad y sesión — DNI como clave, JWT con refresh y BullMQ
owner: TBD
sources:
  - docs/adr/0006-auth-cookie-session.md
  - docs/adr/0015-backend-security.md
  - docs/adr/0014-api-backend-conventions.md
verified: 0d57899
status: draft
---

# ADR 0016 — Identidad y sesión: DNI como clave, JWT con refresh y BullMQ

## Status

Decidido (usuario, 15/12/2026). **Supersede** parcial de [ADR 0006](0006-auth-cookie-session.md): el mecanismo de sesión pasa de cookie de sesión pura a JWT de acceso + refresh revocable; el resto del ADR 0006 sigue vigente donde este no lo contradice.

## Decision

- **Identificador de acceso:** el **DNI** es la clave de login, único e irrepetible en todo el sistema (constraint de unicidad en USUARIO). El email queda como dato secundario y canal de recuperación. A partir del DNI el usuario se vincula a su legajo/matrícula cuando corresponde (docentes y preceptores tienen usuario; el alta de alumnos sigue por Preceptoría, ADR 0010).
- **Sesión:** JWT de **acceso con vigencia de 2 h** (el mínimo expandible: la ventana puede alargarse por rol o entorno) + **refresh token revocable** guardado **hasheado** en la base (tabla del modelo de datos). El refresh permite renovar y **revocar de verdad**: logout, cambio de contraseña, y baja de cuenta por el super administrador invalidan los refresh activos (rotación de token en cada renovación). El front muestra **alerta de vencimiento de sesión** antes del corte.
- **Transporte:** ambos tokens viajan en cookies `httpOnly`/`Secure`/`SameSite=Lax` — no en localStorage (mitiga XSS; mantiene la política de CSRF del ADR 0015 con la validación de `Origin`). Tradeoff registrado: la revocación inmediata solo alcanza al refresh; un access token ya emitido vive hasta su vencimiento (máx. 2 h).
- **Passport:** estrategias `passport-local` (DNI + contraseña) y `passport-jwt`, con claims mínimos (id de usuario, rol, versión de credenciales) — cada rol carga solo lo que necesita.
- **Contraseñas y recuperación:** igual al ADR 0015 (bcryptjs, cambio forzado al primer login). La recuperación de acceso queda como la planteada: el super administrador restablece; **en una etapa siguiente** se agrega una librería de envío de correo para autorecuperación de usuario y contraseña (interfaz de servicio con implementación intercambiable, p. ej. nodemailer/Resend).
- **BullMQ + Redis:** infraestructura de **jobs asincrónicos**, no de persistencia de datos (esa sigue siendo PostgreSQL/Drizzle, ADR 0004). Cola y worker para: procesamiento de lotes de importación (CSV/XLSX/ODS; actualiza la expectativa sincrónica del ADR 0014: la carga sube y el procesamiento corre en cola), generación de XLSX/PDF de cierres (ADR 0012) y, en su momento, el envío de correos. Con: reintentos con backoff exponencial, cola de mensajes muertos, jobs idempotentes y `graceful shutdown`. Redis entra al Compose (ADR 0013) con healthcheck; también habilita caché futura si hiciera falta.
- **Trazabilidad:** logs estructurados (pino) con request-id en toda la API **más** una tabla `AUDIT_LOG` en la base para eventos de dominio (altas/bajas/reset de cuentas, correcciones de asistencia, publicación de informes, acciones del super administrador) con autor, acción, recurso, fecha — auditable por la institución.
- **Invalidación global:** cambio de contraseña o reset incrementa la versión de credenciales; los JWT emitidos con la versión vieja quedan inválidos sin esperar su vencimiento.

## Alternatives considered

| Option | Why not |
|---|---|
| Mantener cookie de sesión pura (ADR 0006) | Era la decisión vigente; el usuario la reemplazó explícitamente por JWT + refresh con ventana de 2 h. La revocación real se conserva vía refresh en base. |
| JWT solo (sin refresh en base) | Sin revocación real hasta 2 h; el refresh hasheado en base la devuelve. |
| Tokens en localStorage | Expuesto a XSS; con httpOnly el robo de script no alcanza el token. |
| Email de recuperación desde el día 1 | Infra de correo sin definir; queda como etapa siguiente con interfaz intercambiable. |
| BullMQ para escrituras de dominio | La persistencia de datos es relacional y transaccional (Postgres); la cola es para trabajo asincrónico, no para guardar datos de negocio. |

## Consequences

- **Good:** login por DNI (lo que la escuela usa de verdad); revocación real de sesión vía refresh; jobs largos (importaciones, XLSX) fuera del request HTTP; trazabilidad de dominio consultable desde la base.
- **Bad:** dos piezas de infraestructura más (Redis + worker) en el Compose; la revocación de access tokens tiene lag hasta su vencimiento; las estrategias de Passport son middleware Express (encaje válido con el adapter Express del ADR 0003, a vigilar en Bun).
- **Follow-ups:** módulo `auth` en el scaffold con Passport + guardas; tabla de refresh tokens y AUDIT_LOG en la migración 0001; worker de BullMQ como servicio del Compose; alerta de vencimiento en el front; etapa siguiente — autorecuperación por correo.
