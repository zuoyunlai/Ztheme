# 生产镜像：多阶段构建，运行时不带源码、devDependencies 与本地数据
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# 构建期不需要真实数据库；这里只提供能通过类型/构建的占位值
# 站点地址在 build 时内联给客户端，需要时用 --build-arg 传入
ARG NEXT_PUBLIC_SITE_URL=""
ENV NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL="postgres://build:build@127.0.0.1:5432/build" \
    BETTER_AUTH_SECRET="build-only-secret-build-only-secret-1234" \
    NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL}"
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN apk add --no-cache libc6-compat \
  && addgroup -S -g 1001 nodejs \
  && adduser -S -u 1001 -G nodejs nextjs \
  && mkdir -p /app/.uploads \
  && chown -R nextjs:nodejs /app/.uploads

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# 运行时 instrumentation 会从 ./drizzle 读取迁移
COPY --from=builder --chown=nextjs:nodejs /app/drizzle ./drizzle

USER nextjs
EXPOSE 3000

CMD ["node", "server.js"]
