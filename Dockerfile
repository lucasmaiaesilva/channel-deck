FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig*.json ./
COPY src ./src
COPY scripts ./scripts
COPY ui ./ui
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/ui/dist ./ui/dist
COPY db ./db
USER node
EXPOSE ${PORT}
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "require('node:http').get({ port: Number(process.env.PORT), path: '/healthz' }, res => { res.resume(); if (res.statusCode !== 200) process.exitCode = 1 })"]
CMD ["node", "dist/src/index.js"]
