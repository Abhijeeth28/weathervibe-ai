# Multi-stage Docker build for unified Railway deployment (API + MCP Servers + React UI)
FROM node:22-alpine AS builder

WORKDIR /app

# Copy workspace manifests first for optimal Docker layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/mcp-weather/package.json ./packages/mcp-weather/
COPY packages/mcp-spotify/package.json ./packages/mcp-spotify/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN npm ci

# Copy full monorepo source and build all workspaces
COPY packages ./packages
COPY apps ./apps

RUN npm run build

# Prune devDependencies for smaller runtime image while keeping compiled workspace packages
RUN npm prune --omit=dev

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/mcp-weather/package.json ./packages/mcp-weather/package.json
COPY --from=builder /app/packages/mcp-weather/dist ./packages/mcp-weather/dist
COPY --from=builder /app/packages/mcp-spotify/package.json ./packages/mcp-spotify/package.json
COPY --from=builder /app/packages/mcp-spotify/dist ./packages/mcp-spotify/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/web/dist ./apps/web/dist

EXPOSE 3001

CMD ["node", "apps/api/dist/index.js"]
