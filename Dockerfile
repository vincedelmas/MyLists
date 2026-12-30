ARG BUN_VERSION=1.5.0
FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .


ARG VITE_BASE_URL
ARG VITE_CONTACT_MAIL
ARG VITE_PUBLIC_POSTHOG_KEY
ARG VITE_PUBLIC_POSTHOG_HOST
RUN test -n "$VITE_BASE_URL"
RUN VITE_BASE_URL="$VITE_BASE_URL" \
    VITE_CONTACT_MAIL="$VITE_CONTACT_MAIL" \
    VITE_PUBLIC_POSTHOG_KEY="$VITE_PUBLIC_POSTHOG_KEY" \
    VITE_PUBLIC_POSTHOG_HOST="$VITE_PUBLIC_POSTHOG_HOST" \
    bun run build


FROM debian:trixie-slim AS runtime
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libsqlite3-0 libstdc++6 util-linux \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 1000 bun \
    && useradd -u 1000 -g 1000 -m -s /bin/sh bun
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_URL=/data/database/site.db \
    BASE_UPLOADS_LOCATION=/data/images \
    UPLOADS_DIR_NAME=images \
    REDIS_URL=redis://redis:6379

COPY --from=build --chown=bun:bun /app/dist/fonts ./fonts
COPY --chown=bun:bun drizzle ./drizzle
COPY --chown=bun:bun public/static ./public/static
COPY --from=build --chown=bun:bun /app/dist/mylists ./mylists
COPY --from=build --chown=bun:bun /app/dist/client ./client
RUN mkdir -p /data/database /data/images /data/logs && chown -R bun:bun /data
USER bun
EXPOSE 3000


CMD ["/app/mylists"]
