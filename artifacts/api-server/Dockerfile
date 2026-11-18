# =============================================================================
# artifacts/api-server/Dockerfile — Fase 6
#
# Build em dois estágios:
#   1. builder — compila TypeScript → CJS com esbuild
#   2. runtime — imagem mínima só com o bundle e deps de produção
# =============================================================================

# -----------------------------------------------------------------------------
# Estágio 1: build
# -----------------------------------------------------------------------------
FROM node:24-bookworm AS builder
WORKDIR /app

# Copiar apenas os arquivos de workspace necessários (sem o monorepo inteiro)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./

# Copiar somente os pacotes que o api-server precisa
COPY lib/db/        ./lib/db/
COPY artifacts/api-server/ ./artifacts/api-server/

# Instalar pnpm e dependências do workspace
RUN npm install -g pnpm@10 --silent && \
    pnpm install --frozen-lockfile --silent

# Compilar TypeScript → bundle CJS (Fase 6: esbuild, sem source maps em prod)
ENV NODE_ENV=production
RUN pnpm --filter @workspace/api-server run build

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:8080/api/healthz || exit 1

CMD ["node", "artifacts/api-server/dist/server.cjs"]
