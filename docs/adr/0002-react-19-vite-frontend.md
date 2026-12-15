---
title: 0002 — React 19 + Vite en el frontend
owner: TBD
sources:
  - TBD
verified: TBD (greenfield, no git history yet)
status: draft
---

# 0002. React 19 + Vite en el frontend

- **Status:** accepted
- **Date:** 2026-12-15
- **Deciders:** usuario (decisión explícita de arquitectura); equipo todavía no constituido
- **Affects:** contenedor `apps/web`; pantallas del piloto (DER, *Pantallas y acceso propuestos*)

## Context

La aplicación es una herramienta interna autenticada para la institución: no hay
visitantes anónimos ni necesidad de posicionamiento en buscadores. Las pantallas del
piloto están descritas en *Pantallas y acceso propuestos* del DER: **Mis materias**,
**Curso** (nómina, Libro de aula, Asistencia, Registros), **Configuración de materias** e
**Informes** (esta última prevista para una etapa posterior de la interfaz).

La pantalla más exigente es la **matriz de evaluación** (§4 del DER): una fila por alumno y
una columna por evidencia, con edición de la valoración general y del comentario por celda,
apertura de la celda para valorar cada saber vinculado y reimportación de columnas.
El contrato HTTP se genera desde OpenAPI expuesto con `@nestjs/swagger`
([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)).

## Decision

El frontend será una SPA con:

- **React 19** con **Vite** y **TypeScript estricto**.
- **TanStack Router** para el enrutado.
- **TanStack Query** para el estado de servidor y el cacheo de consultas.
- **TanStack Table** para la matriz de notas editable.

El cliente HTTP tipado se genera a partir del OpenAPI del backend
([ADR 0003](0003-nestjs-modular-monolith-on-bun.md)); no se usa tRPC ni Eden.

## Alternatives considered

| Option | Why not |
|---|---|
| Angular 19+ | El usuario eligió React; además se buscó mejor compartición de tipos extremo a extremo para este stack (TS estricto + contrato OpenAPI generado). |
| Next.js | Es una aplicación interna autenticada: el renderizado en servidor y el SEO no aportan valor y suman un servidor que operar. |

## Consequences

- **Good:** build simple de SPA; TanStack Table permite controlar edición, columnas derivadas y carga de muchas celdas; el cliente tipado mantiene el contrato alineado con el backend.
- **Bad:** al ser SPA, la sesión y el control de acceso de UI viven en el cliente y la autorización real queda del lado del backend; las pantallas se renderizan en el navegador del usuario.
- **Follow-ups:** generar el cliente desde OpenAPI (herramienta TBD); definir la estrategia de pruebas del frontend (TBD); definir cómo se representa el estado de sesión (TBD, ver [c4-containers](../architecture/c4-containers.md)).

## Open questions

- Herramienta de generación del cliente tipado desde OpenAPI: TBD (owner: equipo de desarrollo).
- Mecanismo de sesión en el cliente (token vs cookie de sesión): TBD (owner: backend y arquitectura; ver [ADR 0003](0003-nestjs-modular-monolith-on-bun.md)).
