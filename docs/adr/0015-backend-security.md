---
title: Seguridad del backend del piloto
owner: TBD
sources:
  - docs/adr/0006-auth-cookie-session.md
  - docs/adr/0009-pilot-minimal-roles.md
  - docs/adr/0013-pilot-docker-compose-deployment.md
  - docs/adr/0014-api-backend-conventions.md
verified: 36e8fde
status: draft
---

# ADR 0015 — Seguridad del backend del piloto

## Status

Decidido (coordinador de arquitectura, 15/12/2026, sobre las decisiones previas de autenticación y roles; el usuario fue informado y puede objetar).

## Decision

- **Sesiones:** cookie `httpOnly`, `Secure`, `SameSite=Lax`, nombre `__Host-session`; el token de sesión se guarda **hasheado** en la base (la tabla SESION del modelo de datos); expiración deslizante de 12 h, adecuada a la jornada escolar; rotación del token en cada login.
- **Contraseñas:** hash con `bcryptjs` (implementación pura en JavaScript, sin módulos nativos: cero riesgo de compatibilidad con Bun; el coste es suficiente para ~700 cuentas). Política: mínimo 10 caracteres, sin reglas de composición (NIST SP 800-63B). Cuenta creada por el super administrador = contraseña temporal + **cambio forzado en el primer inicio de sesión**.
- **Recuperación de acceso:** en el piloto, el super administrador restablece la contraseña; sin envío de correo (cierra la pregunta abierta del ADR 0006; queda registrada la evolución futura si la institución adopta correo).
- **CSRF:** tres capas — `SameSite=Lax`, validación de la cabecera `Origin` en un guard global para toda petición que muta, y token doble para los flujos que lo necesiten.
- **Brute force:** `@nestjs/throttler` — login estricto (5 intentos por minuto por IP+email, bloqueo temporal creciente), resto de la API moderado; los intentos fallidos quedan en el log de auditoría.
- **Autorización:** guards por rol (ADR 0009) más **verificación de recurso en los servicios**: el docente opera solo sobre sus asignaciones, Preceptoría sobre sus divisiones, y la ventana de corrección de asistencia (ADR 0008) se valida en el servicio, no solo en la ruta.
- **Entrada:** validación zod en todo DTO (ADR 0014); acceso a datos siempre por Drizzle con consultas parametrizadas — prohibida la concatenación de SQL.
- **CORS:** lista explícita de orígenes (en desarrollo `localhost:5173`); nunca comodín junto a credenciales.
- **Headers y transporte:** `helmet` en la API; **Caddy como reverse proxy dentro del Compose** (ADR 0013) con HTTPS de CA interna desde el arranque — requerido porque la cookie es `Secure`; en producción, TLS del dominio y HSTS en el proxy.
- **Archivos importados:** límite 10 MB (ADR 0014), validación de extensión y MIME real (sniffing), nombre aleatorizado, almacenamiento fuera del árbol servido por la web.
- **Secretos:** variables de entorno validadas con zod al arranque (ADR 0014); `.env` fuera del repositorio; ningún secreto por defecto en el código.
- **Backups:** el dump diario offsite del ADR 0013 se **cifra** en el destino (rclone crypt) — los datos incluyen menores de edad.
- **Auditoría:** correcciones de asistencia con autor/fecha/estado anterior (ADR 0008), acciones de alta/baja/reset del super administrador, e intentos de login fallidos.
- **Fuera del piloto:** autenticación de dos factores; integración de correo; matriz de permisos configurable (ADR 0009).

## Alternatives considered

| Option | Why not |
|---|---|
| `argon2id` nativo (`@node-rs/argon2`) | Hash más moderno, pero módulo nativo: exactamente el tipo de dependencia que el riesgo Bun/NestJS del ADR 0003 aconseja evitar; `bcryptjs` puro alcanza para esta escala. |
| Reglas de composición de contraseña (mayúsculas, símbolos) | Desaconsejado por NIST 800-63B: empujan patrones predecibles; manda la longitud mínima. |
| JWT sin estado + refresh | Ya rechazado en ADR 0006: sin revocación inmediata. |
| Token de sesión plano en la base | Un robo de la base permitiría secuestrar sesiones activas; hasheado, no. |
| Piloto en HTTP simple dentro de la red escolar | La cookie `Secure` no funcionaría y las credenciales viajarían en claro en el WiFi de la escuela; Caddy con CA interna lo resuelve con costo mínimo. |
| Rate limiting solo en login | El resto de la API también queda expuesta a abuso; un throttler global es una línea. |

## Consequences

- **Good:** defensa en profundidad con piezas estándar (helmet, throttler, guards); el cambio forzado de contraseña cierra el hueco del alta administrativa; el HTTPS interno permite la política de cookie correcta desde el primer día.
- **Bad:** Caddy agrega un contenedor al Compose; la validación de `Origin` exige configurarla por entorno (dev, piloto, producción); `bcryptjs` es más lento que argon2 nativo (irrelevante a esta escala).
- **Follow-ups:** middleware de seguridad como módulo compartido en el scaffold (guards de rol, filtro de origen, throttler, helmet); exigencia de contraseña temporal y cambio forzado en el flujo de alta de usuarios; rotación y expiración exacta de sesiones parametrizables por entorno.
