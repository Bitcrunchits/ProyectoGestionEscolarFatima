# Web React + Vite (ADR 0002) — build estático servido por nginx.
FROM oven/bun:1.2 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY apps/web apps/web
COPY packages/shared packages/shared
COPY tsconfig.base.json ./
RUN bun run --cwd apps/web build

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
