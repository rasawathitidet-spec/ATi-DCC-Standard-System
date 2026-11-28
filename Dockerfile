# ATi-DCC & Standard System — image สำหรับ Google Cloud Run
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN node build.js
USER node
EXPOSE 8080
CMD ["node", "server/index.js"]
