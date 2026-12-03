# syntax=docker/dockerfile:1
# Dos objetivos: `web` (sin navegador) y `worker` (con Chromium).
#   docker build --target web    -t atalaya-web .
#   docker build --target worker -t atalaya-worker .

ARG NODE_IMAGE=node:22-bookworm-slim
ARG BUN_IMAGE=oven/bun:1.4.2-debian

# Construcción: Bun solo gestiona paquetes y empaqueta; el runtime es Node.
FROM ${BUN_IMAGE} AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

# Dependencias de producción (del trabajador solo se copian playwright-core y el SDK de agente de Claude con su binario).
FROM ${BUN_IMAGE} AS worker-deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# SDK del agente de Claude, solo con el binario que sirve aquí (glibc). El paquete trae también los de musl, que no se
# usan: podarlos antes de copiarlos deja la imagen web en unos 1,1 GB en vez de 1,58 GB.
FROM ${NODE_IMAGE} AS sdk
WORKDIR /app
COPY --from=worker-deps /app/node_modules/@anthropic-ai ./node_modules/@anthropic-ai
RUN rm -rf node_modules/@anthropic-ai/claude-agent-sdk-*-musl

# Web: sin Chromium ni playwright-core, pero con el SDK del agente de Claude: el asesor de la fase 6 y el resumen de
# informes llaman al proveedor desde el proceso web, y el SDK se carga con `import()` en tiempo de ejecución.
FROM ${NODE_IMAGE} AS web
ENV NODE_ENV=production PORT=3060
WORKDIR /app
COPY --from=sdk /app/node_modules/@anthropic-ai ./node_modules/@anthropic-ai
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 3060
CMD ["node", ".output/server/index.mjs"]

# Trabajador: Chromium en ruta fija, tini como PID 1 y usuario sin privilegios.
# Ejecutar con `--ipc=host` o `/dev/shm` ampliado (ver README).
FROM ${NODE_IMAGE} AS worker
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
WORKDIR /app
COPY --from=worker-deps /app/node_modules/playwright-core ./node_modules/playwright-core
COPY --from=sdk /app/node_modules/@anthropic-ai ./node_modules/@anthropic-ai
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini \
 && node node_modules/playwright-core/cli.js install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/* \
 && chmod -R a+rX /opt/pw-browsers
COPY --from=build --chown=node:node /app/.output ./.output
USER node
ENTRYPOINT ["tini", "--"]
CMD ["node", ".output/scripts/worker.mjs"]
