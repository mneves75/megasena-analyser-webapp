# syntax=docker/dockerfile:1.4

# ============================================================================
# Mega-Sena Analyzer - Production Dockerfile (Runtime-Only)
# Pre-build locally, then copy artifacts to avoid QEMU/AVX issues
# ============================================================================
#
# USAGE:
#   1. Build Next.js:           bun run build
#   2. Preparar dist/standalone: bun run dist:standalone
#   3. Build image:             docker build -t megasena-analyser .
# ============================================================================

# node:<.nvmrc>-alpine — index digest verified 2026-11-11 via
# `docker buildx imagetools inspect node:26.13.0-alpine`; the tag must equal .nvmrc
# (tests/scripts/supply-chain-controls.test.ts).
# Keep the comment on its own line: Docker has no inline comments, so a trailing
# `# ...` after AS makes the parser see five arguments and reject the FROM.
FROM node:26.13.0-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216 AS deps

WORKDIR /deps

# Node 25+ não traz mais o corepack: instalamos a versão fixada antes dos
# manifestos para manter esta camada em cache quando package.json/lockfile mudam.
RUN npm install -g corepack@0.36.0 && corepack enable

# pnpm gerencia dependências (nodeLinker: hoisted gera node_modules plano,
# copiável para a imagem de runtime Bun). corepack respeita packageManager
# (versão e hash sha512).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN --mount=type=cache,id=megasena-corepack,target=/root/.cache/node/corepack \
    --mount=type=cache,id=megasena-pnpm-store,target=/pnpm/store \
    COREPACK_HOME=/root/.cache/node/corepack \
    pnpm install --prod --frozen-lockfile --store-dir=/pnpm/store

# Stable Bun runtime pinned by immutable image digest.
# Digest verified: 2026-09-15 / 1.4.2 via `docker buildx imagetools inspect oven/bun:1.4.2-alpine`
# (1.4.2 fixes a GC-thread crash/hang in Array splice/shift on musl, i.e. this image).
FROM oven/bun:1.4.2-alpine@sha256:d888c0ae6c86d7866ff10c5aafdd9077b36aee6455b33dd270fb93c0dd5cef6f AS runtime

WORKDIR /app

# The pinned base (re-verified 2026-09-25: upstream digest unchanged) still ships
# OpenSSL 3.5.7, flagged HIGH by the blocking Trivy gate (CVE-2026-14456). The
# version constraint fails the build if the fixed package is ever unavailable.
# Drop the OpenSSL constraints once the base image carries >= 3.5.8.
# Combined with curl (for HEALTHCHECK) in one layer to avoid a duplicate APK index fetch.
RUN apk add --no-cache --upgrade 'libssl3>=3.5.8-r0' 'libcrypto3>=3.5.8-r0' curl

# Runtime state must be writable by the non-root Bun user; application code stays
# root-owned so a compromised process cannot persist by rewriting it.
RUN mkdir -p /app/db /app/logs && chown bun:bun /app/db /app/logs

# Environment variables with defaults
ENV NODE_ENV=production \
    PORT=80 \
    API_PORT=3201 \
    API_HOST=localhost \
    DATABASE_PATH=/app/db/mega-sena.db \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0

# Expose ports
# 80: Next.js application
# 3201: Bun API server
EXPOSE 80 3201

# Health check using curl (alpine has curl available)
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD curl -f http://localhost:3201/api/health || exit 1

# Copy production dependencies installed inside the Linux image build.
# Placed before volatile app/standalone layers (and linked independently) so
# code or UI changes never invalidate or re-upload node_modules.
COPY --from=deps --link /deps/node_modules ./node_modules

# Rarely-changing runtime config and static assets
COPY bunfig.toml tsconfig.json ./
COPY public ./public

# Copy database migrations to BOTH locations (no --link on /app/db so its
# bun:bun ownership from the mkdir/chown layer above is preserved):
# 1. /app/db/migrations - will be overwritten by volume mount (for fallback)
# 2. /app/migrations-source - backup that won't be overwritten
COPY db/migrations ./db/migrations
COPY db/migrations ./migrations-source

# Startup and operational CLI scripts (rarely change):
# - backfill-prizes.ts + cli-args.ts: re-hydrate prize columns on a live volume
# - import-draws.ts: append new draws from db/seed/draws.json without a file swap
COPY scripts/start-docker.ts \
     scripts/check-production-freshness.ts \
     scripts/check-edge-csp.ts \
     scripts/backfill-prizes.ts \
     scripts/import-draws.ts \
     ./scripts/
COPY scripts/cli-args.ts ./scripts/cli-args.ts

# Application metadata and API/shared source (change more often than deps/scripts)
COPY package.json ./package.json
COPY lib ./lib
COPY server.ts ./server.ts

# Copy pre-built Next.js standalone output last (most volatile layer).
# Copy only .next and server.js (not dist/standalone/node_modules or package.json)
# so host-traced files cannot overwrite the Linux-musl /app/node_modules even
# when building from a tarball without .dockerignore.
# NOTE: Gere `dist/standalone/` com `bun run dist:standalone` antes do build da imagem
COPY dist/standalone/.next ./.next
COPY dist/standalone/server.js ./server.js

# Next.js writes optimized images and fetch-cache entries here at runtime.
RUN mkdir -p /app/.next/cache && chown bun:bun /app/.next/cache

USER bun

# Start both servers using Bun. `bunfig.toml` enables noOrphans so nested Bun
# processes exit if their parent process is killed.
CMD ["bun", "scripts/start-docker.ts"]
