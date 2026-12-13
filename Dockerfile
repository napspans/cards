FROM node:20-alpine AS base
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY web ./web
COPY sample ./sample
USER 1000:1000
EXPOSE 8790
CMD ["node", "server.js", "0.0.0.0:8790", "/data"]

FROM base AS full
COPY packs ./packs

FROM base AS core
