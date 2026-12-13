# MUNSHI — build the React app, then run the Node server that serves it.
# Node 22+ has node:sqlite built in; no native modules to compile.

# ---- 1. build the web app (React + Vite) into /app/dist
FROM node:22-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.js ./
COPY web ./web
COPY server/advance.js ./server/advance.js
COPY server/nlu ./server/nlu
RUN npx vite build

# ---- 2. runtime: server + built app only
FROM node:22-slim
ENV NODE_ENV=production \
    PORT=3000 \
    MUNSHI_DB_PATH=/app/data/munshi.db
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY --from=web /app/dist ./dist
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
