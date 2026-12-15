FROM node:24-slim AS webbuild

WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:24-slim AS botbuild

WORKDIR /app
COPY bot/package.json bot/package-lock.json ./
RUN npm ci

COPY bot/tsconfig.json ./
COPY bot/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8791 \
    DB_PATH=/data/bot.db \
    WEB_DIST=/app/web

COPY --from=botbuild /app/package.json ./package.json
COPY --from=botbuild /app/node_modules ./node_modules
COPY --from=botbuild /app/dist ./dist
COPY --from=webbuild /web/dist ./web

RUN mkdir -p /data && chown 1000:1000 /data
USER 1000:1000
EXPOSE 8791

HEALTHCHECK --interval=30s --timeout=3s --start-period=15s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8791/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "dist/index.js"]
