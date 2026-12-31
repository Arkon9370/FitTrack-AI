FROM node:24.23.0-alpine3.25@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54 AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    set -e; \
    if [ "$(npm --version)" != "10.9.11" ]; then \
        npm install --global --no-audit --no-fund npm@10.9.11; \
    fi; \
    npm ci --no-audit --no-fund

FROM dependencies AS build
COPY app ./app
COPY components ./components
COPY lib ./lib
COPY public ./public
COPY types ./types
COPY instrumentation.ts next.config.ts proxy.ts tsconfig.json ./

ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_DEMO_ENABLED
RUN --mount=type=cache,target=/app/.next/cache \
    test -n "$NEXT_PUBLIC_SUPABASE_URL" || \
    { echo 'NEXT_PUBLIC_SUPABASE_URL is required' >&2; exit 1; }; \
    test -n "${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-$NEXT_PUBLIC_SUPABASE_ANON_KEY}" || \
    { echo 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY is required' >&2; exit 1; }; \
    AI_PROVIDER=mock npm run build

FROM dependencies AS production-dependencies
RUN --mount=type=cache,target=/root/.npm npm prune --omit=dev --offline --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/next.config.ts /app/tsconfig.json ./
COPY --from=build /app/public ./public
COPY --from=build --chown=node:node /app/.next ./.next
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
