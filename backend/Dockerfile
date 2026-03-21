FROM node:20-alpine AS base

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache wget

COPY --from=base /app/node_modules ./node_modules
COPY . .

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD wget -q --spider http://localhost:3000/health || exit 1

CMD ["sh", "-c", "npm run migrate && npm run start"]
