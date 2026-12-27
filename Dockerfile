# The three parts that run on a server. The phone app is not one of them.
#   docker build --target api -t herpages-api .       (also: --target worker, --target web)
#   docker run --env-file .herpages/api.env -e API_HOST=0.0.0.0 -p 3001:3001 herpages-api
# No setting or key is ever part of an image: they are given when it starts.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /herpages
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter @herpages/api... --filter @herpages/worker... --filter @herpages/web...
RUN pnpm --filter @herpages/api --filter @herpages/worker build && WEB_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1 pnpm --filter @herpages/web build

FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
ENV NODE_ENV=production
WORKDIR /app
USER node

FROM base AS api
COPY --from=build /herpages/services/api/dist/main.mjs ./
ENV API_HOST=0.0.0.0 API_PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.API_PORT||3001)+'/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "main.mjs"]

FROM base AS worker
COPY --from=build /herpages/services/worker/dist/main.mjs ./
CMD ["node", "main.mjs"]

FROM base AS web
COPY --from=build /herpages/apps/web/.next/standalone ./
COPY --from=build /herpages/apps/web/.next/static ./apps/web/.next/static
ENV HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
