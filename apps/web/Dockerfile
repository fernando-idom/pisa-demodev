FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN npm install --workspace=@pisa/shared --workspace=@pisa/web

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build --workspace=@pisa/shared && npm run build --workspace=@pisa/web

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
