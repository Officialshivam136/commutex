# CommuteX: one image that serves the website and the API from the same origin.
#   docker build -t commutex .
#   docker run -p 4000:4000 --env-file server/.env.production commutex
# Configuration comes only from environment variables (see server/.env.example); no secrets are baked in.

# ---- Website ----
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- API ----
FROM node:22-alpine AS api
WORKDIR /api
# The embedded test database is a dev dependency; don't download its MongoDB binary here.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY server/package.json server/package-lock.json server/.npmrc ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

# ---- Runtime ----
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=4000 \
    WEB_DIST=/app/web
WORKDIR /app
COPY --from=api --chown=node:node /api/package.json ./
COPY --from=api --chown=node:node /api/node_modules ./node_modules
COPY --from=api --chown=node:node /api/dist ./dist
COPY --from=web --chown=node:node /web/dist ./web
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
