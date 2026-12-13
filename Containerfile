# syntax=docker/dockerfile:1

FROM docker.io/library/node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN npm ci

COPY backend/ ./backend/
COPY frontend/ ./frontend/

RUN npm --workspace=backend run prisma:generate
RUN npm --workspace=backend run build

ARG VITE_API_BASE_URL=/api
ARG VITE_SSO_ISSUER=https://sso.yts.sch.id
ARG VITE_SSO_CLIENT_ID=pusdatin-spa

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_SSO_ISSUER=${VITE_SSO_ISSUER} \
    VITE_SSO_CLIENT_ID=${VITE_SSO_CLIENT_ID}

RUN npm --workspace=frontend run build

FROM docker.io/library/node:22-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    FRONTEND_DIST_DIR=/app/public

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY backend/prisma ./backend/prisma/

RUN npm ci --omit=dev --workspace=backend --include-workspace-root \
    && npm cache clean --force

COPY --from=builder /app/backend/node_modules/.prisma ./backend/node_modules/.prisma
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/frontend/dist ./public

RUN chown -R node:node /app

USER node

EXPOSE 3001

CMD ["node", "backend/dist/src/main.js"]
