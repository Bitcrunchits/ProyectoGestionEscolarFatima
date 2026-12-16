# API NestJS sobre Bun (ADR 0003) — imagen multi-stage.
FROM oven/bun:1.2 AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile

FROM oven/bun:1.2 AS build
WORKDIR /app
COPY --from=deps /app ./
COPY apps/api apps/api
COPY packages/shared packages/shared
RUN bun run --cwd apps/api typecheck && bun run --cwd apps/api build

FROM oven/bun:1.2-slim AS runtime
WORKDIR /app
ENV NODE_ENV=pilot
COPY --from=build /app/apps/api/dist dist
COPY --from=build /app/node_modules node_modules
EXPOSE 3000
# /health se agrega al compose; curl está en la imagen slim vía apt si falta.
CMD ["bun", "run", "dist/main.js"]
