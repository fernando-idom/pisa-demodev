FROM node:24-alpine AS builder
WORKDIR /app
ENV SCARF_ANALYTICS=false

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@pisa/shared --workspace=@pisa/api

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build --workspace=@pisa/shared \
 && npm run db:generate --workspace=@pisa/api \
 && npm run build --workspace=@pisa/api

FROM builder AS production-dependencies
RUN npm prune --omit=dev

FROM builder AS migrate
CMD ["./node_modules/.bin/prisma", "migrate", "deploy", "--schema=apps/api/prisma/schema.prisma"]

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY --chown=node:node --from=production-dependencies /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --chown=node:node --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --chown=node:node --from=builder /app/apps/api/package.json ./apps/api/
COPY --chown=node:node --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --chown=node:node --from=builder /app/apps/api/dist ./apps/api/dist

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node
EXPOSE 8080
CMD ["node", "apps/api/dist/main.js"]
