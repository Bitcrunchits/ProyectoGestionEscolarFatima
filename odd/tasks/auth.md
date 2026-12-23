# Autenticación: DNI + JWT 2h + refresh revocable

Módulo auth completo del piloto según ADR 0016/0015, con guards de rol y cambio forzado de contraseña.

## Specs

- S1: `POST /api/v1/auth/login` con DNI + contraseña (passport-local): emite JWT de acceso (TTL 2h expandible por env) + refresh token revocable **hasheado** en la tabla `refresh_token` (rotación en cada renovación), ambos en cookies `httpOnly`/`SameSite=Lax` (`Secure` solo en pilot/production). Respuesta incluye usuario (dni, rol) y `debeCambiarContrasena`. Sin Bearer, sin localStorage (ADR 0016).
- S2: `POST /api/v1/auth/refresh` rota el refresh (revoca el usado, emite uno nuevo) y renueva el access; `POST /api/v1/auth/logout` revoca el refresh y limpia cookies; `GET /api/v1/auth/me` devuelve el usuario autenticado (ADR 0016).
- S3: `POST /api/v1/auth/cambiar-contrasena` (autenticado): verifica contraseña actual, aplica bcryptjs cost 12, apaga `debe_cambiar_contrasena`, incrementa `version_credenciales` y revoca todos los refresh activos (ADR 0015/0016).
- S4: Guard JWT global con `@Public()` para login/refresh/health/docs; guard de roles `@Roles(...)` con los códigos de `@fatima/shared` (ADR 0009/0016); los claims del JWT llevan id, rol y `version_credenciales` (versión vieja = token inválido).
- S5: Throttler estricto en login (5/min por IP) y moderado global (ADR 0015); validación de cabecera `Origin` en toda petición que muta (no-GET) contra `WEB_ORIGIN`.
- S6: Auditoría en `audit_log`: intentos de login fallidos, cambios de contraseña, logouts con refresh revocado (autor, acción, fecha; detalle JSONB sin secretos) (ADR 0016).
- S7: Env nuevos validados con zod **sin defaults de secretos** (lección R1-001): `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` requeridos; `JWT_ACCESS_TTL` default `2h`; `JWT_REFRESH_TTL` default `30d`.
- S8: La API arranca con todo esto activo; los endpoints existentes (`/health`, `/docs` dev) siguen funcionando con `@Public()`.
- S9: Web: login funcional por DNI (form real contra la API), pantalla de cambio de contraseña cuando `debeCambiarContrasena`, y consulta `me` en la home autenticada. Sin alerta de vencimiento aún (follow-up registrado).

## Tasks

- T1: S1-S8 — módulo auth en apps/api. **Commit 8e51916.**
- T2: S9 — web: login real + cambio de contraseña + me. **Commit cf387cc.**
- T3: Verificación completa observada + commits por unidad. **Verificado (probes curl a-j + smoke final del coordinador).**

## Log

- L1 (17/12/2026): Usuario: "arranquemos" — retoma del plan acordado al cerrar datos-iniciales (memoria: siguiente feature auth).
- L2 (17/12/2026): Feature completa y commiteada (8e51916 api, cf387cc web). Evidencia: probes curl a-j del worker verbatim (login 401/200, cookies httpOnly, me 200, cambio de contraseña con invalidación de versión, refresh con rotación verificada en psql, logout con revocación, throttle 429, Origin 403) + spot check del coordinador (health público, me 401 problem+json, login_fallido auditado) + smoke final con estado primer login. Notas: cookie-parser agregado (necesario para cookies httpOnly); seed/API ahora exigen SUPER_ADMIN_PASSWORD y JWT secrets por entorno (sin defaults, lección R1-001); admin reseatado a estado primer login (contraseña temporal, cambio forzado, sin refresh activos); audit_log conserva las filas de los probes como historial. Alerta de vencimiento de sesión en el front: follow-up registrado.
- L3 (17/12/2026): Review nativo del rango (lineage review-b6f4c355e4a3bfc7, riesgo alto, consentimiento del usuario): verificador independiente 7/8 PASS (fix abd5230: rotación de refresh atómica y condicional; el FAIL del guard Origin sobre HEAD/OPTIONS se acepta como correcto — métodos sin mutación, OPTIONS requerido para preflight CORS). Review: 1 hallazgo CRÍTICO corregido (3f718a6: validación zod del login movida a LocalStrategy.authenticate; body inválido responde 400 con detalle por campo, sin 500 ni filas de audit falsas — probes observados). Cierre: APPROVED con acknowledge quemado. Seguimientos informativos registrados: secretos-plantilla en env.example, refresh client-side ausente, cambio forzado solo cliente, sin tests automatizados, WEB_ORIGIN dev.
