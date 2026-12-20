# Build stage — compatible con Node 22 y bun.lock*
FROM node:22-slim AS builder
WORKDIR /app

COPY package.json bun.lock* package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

COPY index.html tsconfig.json vite.config.ts server.ts metadata.json ./
COPY src ./src

# Compila frontend Vite (dist/) y empaqueta el backend (server.mjs junto a dist/)
RUN npm run build && npm run build:server

# Runtime stage — imagen liviana sin devDependencies ni código fuente
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json bun.lock* package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev --no-audit --no-fund; fi \
  && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.mjs ./server.mjs

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
