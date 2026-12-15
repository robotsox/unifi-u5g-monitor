FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl patch python3 make g++
ARG REV=2585d404ea9bdf248d13ee6dadee3ac27a7d9e69
ARG SHA256=7df43924a1e05bc2a5ac79dd30bfd4d5dcadb0885cae1eaeeac5afef5a60ab8e
RUN curl --fail --location --retry 3 "https://codeload.github.com/Kajkac/unifi-u5g-monitor/tar.gz/${REV}" -o /tmp/source.tgz \
    && echo "${SHA256}  /tmp/source.tgz" | sha256sum -c - \
    && tar xzf /tmp/source.tgz --strip-components=1
RUN npm ci --no-fund --no-audit --ignore-scripts \
    && npm_config_nodedir=/usr/local npm rebuild better-sqlite3
COPY ingress.patch discovery.patch smoke.mjs bands-test.mjs discovery-test.mjs ./
COPY bands.ts discovery.ts address.ts ./server/
COPY Bands.tsx Discovery.tsx bands.css ./src/
RUN patch --batch -p1 < ingress.patch \
    && patch --batch -p1 < discovery.patch \
    && npm run build \
    && node_modules/.bin/tsc -p tsconfig.node.json --noEmit false --allowImportingTsExtensions false --outDir compiled \
    && cp compiled/server/*.js server/ \
    && npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
    && U5G_DATA_DIR=/tmp/fixture node smoke.mjs first \
    && U5G_DATA_DIR=/tmp/fixture node smoke.mjs restart \
    && node bands-test.mjs \
    && node discovery-test.mjs
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/LICENSE /app/CHANGELOG.md ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/compiled/server ./server
COPY --from=build /app/dist ./dist
COPY start.mjs ./
CMD ["node", "start.mjs"]
