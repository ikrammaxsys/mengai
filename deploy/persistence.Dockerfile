FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY server/src ./server/src
COPY server/config ./server/config
COPY shared ./shared
ENV NODE_ENV=production PERSISTENCE_API_HOST=0.0.0.0 PERSISTENCE_API_PORT=4100 PERSISTENCE_MEDIA_DIR=/app/media PERSISTENCE_MUSIC_DIR=/app/media/music
EXPOSE 4100
CMD ["node", "--import", "tsx", "server/src/database/api.ts"]
