---
title: 0006 — Autenticación por sesión de servidor en cookie httpOnly
owner: TBD
sources:
  - DER_Computacion.md
  - doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md
verified: 954482d
status: draft
---

# 0006. Autenticación por sesión de servidor en cookie httpOnly

- **Status:** accepted — parcialmente **superado** por [ADR 0016](0016-dni-jwt-refresh-bullmq.md) (la sesión pasa a JWT de acceso + refresh revocable; login por DNI). La cookie httpOnly, la revocación y el resto de las consecuencias siguen vigentes vía el refresh en base.
- **Date:** 2026-12-15
- **Deciders:** coordinador de arquitectura, con el usuario informado (segunda ronda de decisiones, 2026-12-15); equipo todavía no constituido
- **Affects:** módulo `auth` de `apps/api` y contenedor PostgreSQL; todas las pantallas autenticadas

## Context

El DER exige que el sistema guarde el usuario autenticado y la fecha de firma al firmar una
clase (§3, L105) y que el acceso se filtre por rol, asignación docente, división de
Preceptoría o área (§8, L330). La estructura organizativa confirmada (v9) agrega que el
preceptor accede al libro de aula únicamente de los cursos y divisiones que tiene asignados
([Estructura v9](../../doc_source/01_Documentos_vigentes/Estructura_Organizativa_Confirmada.md)
L46).

La arquitectura ya decidida encuadra el mecanismo: una sola unidad de despliegue de API
([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)), PostgreSQL como única fuente de verdad
([ADR 0004](0004-postgresql-drizzle-persistence.md)) y una sola institución
([ADR 0005](0005-single-institution-scope.md)). El ADR 0003 dejó el mecanismo de
autenticación como pregunta abierta; esta decisión la cierra.

## Decision

La autenticación usa una **sesión de servidor almacenada en la base de datos**, entregada al
navegador en una cookie `httpOnly`. No se usan tokens JWT sin estado.

- La sesión vive en PostgreSQL y se resuelve contra la base en cada pedido autenticado.
- **Revocación inmediata:** invalidar la sesión en la base corta el acceso en el siguiente
  pedido, sin listas de revocación ni espera a que expire un token.
- Un solo despliegue de aplicación, consistente con [ADR 0003](0003-nestjs-modular-monolith-on-bun.md)
  y [ADR 0005](0005-single-institution-scope.md).

> Inferred: los atributos restantes de la cookie (`Secure`, `SameSite`), la duración y la
> renovación de la sesión, la protección CSRF y el flujo de inicio de sesión no fueron
> decididos en esta sesión de decisión; quedan como preguntas abiertas.

## Alternatives considered

| Option | Why not |
|---|---|
| JWT sin estado | La revocación inmediata de una sesión no es posible sin una lista de revocación o sin esperar a la expiración del token. |

## Consequences

- **Good:** la sesión se revoca al instante; no hay un secreto de firma de tokens que rotar; el estado de autorización se lee de la base en cada pedido.
- **Bad:** toda petición autenticada depende de una lectura de PostgreSQL; las sesiones viven en la misma base que los datos de dominio.
- **Follow-ups:** definir el alta y la gestión de cuentas de usuario; definir la expiración y la renovación de sesiones y los atributos de la cookie.

## Open questions

- Alta y gestión de cuentas de usuario (quién crea, edita y da de baja usuarios; recuperación de acceso): decidido (15/12/2026) — un **super administrador** sembrado al arrancar el sistema da de alta, edita y da de baja todas las cuentas y accede a todo; no hay auto-registro. Ver [ADR 0009](0009-pilot-minimal-roles.md).
- Expiración, renovación y atributos de la cookie de sesión, y protección CSRF: TBD (owner: equipo de backend).
