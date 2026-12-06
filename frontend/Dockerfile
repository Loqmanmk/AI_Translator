# syntax=docker/dockerfile:1
# Targets:
#   dev   - Vite dev server with hot reload, source bind-mounted by docker-compose.yml
#   build - production bundle
#   prod  - static files served by unprivileged Nginx, with security headers

# ---------------------------------------------------------------- base
FROM node:26.14.0-alpine AS base
ARG PNPM_VERSION=12.26.0
RUN npm install --global pnpm@${PNPM_VERSION} && npm cache clean --force
WORKDIR /app

# ---------------------------------------------------------------- dev
FROM base AS dev
# The node_modules named volume inherits this ownership on first use.
RUN mkdir -p /app/node_modules && chown -R node:node /app
USER node
EXPOSE 5173
# Install first so the volume stays in step with pnpm-lock.yaml after dependency changes.
CMD ["sh", "-c", "pnpm install --frozen-lockfile && exec pnpm dev"]

# ---------------------------------------------------------------- build
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# ---------------------------------------------------------------- prod
FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim AS prod
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
