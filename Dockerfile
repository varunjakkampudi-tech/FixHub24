# FixHub24 — multi-stage image: web build + API runtime in one container.
# Pre-launch platform baseline (2026-12-17). The API currently runs via tsx
# and the web build via vite preview because package.json has no compiled
# API/static-server start script yet; replacing those with a compiled API
# and a dedicated static server is tracked in docs/PRODUCTION_CHECKLIST.md.
# No secrets are baked into this image; all configuration is runtime env.

# ---- Dependencies -------------------------------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- Web build ----------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- Runtime ------------------------------------------------------------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=4000 \
    WEB_PORT=8080
WORKDIR /app

# Full node_modules are retained because tsx/vite (devDependencies) are the
# current API/web runners. Prune only after compiled start scripts exist.
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY --from=build /app/dist ./dist
COPY api ./api
COPY public ./public

RUN addgroup -S fixhub24 && adduser -S fixhub24 -G fixhub24 \
    && chown -R fixhub24:fixhub24 /app
USER fixhub24

EXPOSE 8080 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${API_PORT}/health/live" || exit 1

# API in the background, web preview in the foreground. Put a TLS reverse
# proxy (Caddy/Nginx) in front on the host; never expose this directly as
# the public production endpoint without it. See docs/runbooks/deployment.md.
CMD ["sh", "-c", "node --import tsx api/server.ts & exec npx vite preview --host 0.0.0.0 --port ${WEB_PORT}"]
