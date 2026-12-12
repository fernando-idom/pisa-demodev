FROM node:24-alpine AS builder
WORKDIR /app
ENV SCARF_ANALYTICS=false

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace=@pisa/shared --workspace=@pisa/web

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build --workspace=@pisa/shared && npm run build --workspace=@pisa/web

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

FROM runtime AS local
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080

FROM runtime AS cloud-run
ENV PORT=8080
ENV NGINX_ENVSUBST_FILTER=^PORT$
COPY apps/web/nginx.cloud-run.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 8080
