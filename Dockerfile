FROM node:22-bookworm-slim AS build

WORKDIR /app

ENV NG_CLI_ANALYTICS=false
ENV CI=true
# AG Grid + Angular 21: build de produção precisa de mais heap.
# VPS de dev (2 GB RAM + swap) passa um valor menor via NODE_MAX_OLD_SPACE (docker-compose.dev.yml).
ARG NODE_MAX_OLD_SPACE=4096
ENV NODE_OPTIONS=--max-old-space-size=${NODE_MAX_OLD_SPACE}

COPY package*.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npx ng build --configuration=production --verbose=false

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/GTS-FrontEnd/browser /usr/share/nginx/html

EXPOSE 80
