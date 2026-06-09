# Next.js web app, dev mode (next dev --turbopack with hot reload).
#
# Build context is the repo root. Source is bind-mounted at runtime (see
# docker-compose.dev.yml); this image only bakes the installed dependencies so
# the first boot does not pay an install on every `up`.

FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
# socat forwards container-local localhost:3210/3211 to the Convex backend, so
# the single NEXT_PUBLIC_* value (localhost, for the browser) also works for
# server-side fetches inside this container. See docker/web-entrypoint.sh.
RUN apt-get update && apt-get install -y --no-install-recommends socat \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

# Copy only manifests first so the install layer caches across source edits.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/web/package.json apps/web/package.json
COPY packages/api/package.json packages/api/package.json
COPY packages/engine/package.json packages/engine/package.json
COPY apps/docs/package.json apps/docs/package.json
COPY apps/cli/package.json apps/cli/package.json

# Install only what the dev stack runs: web (+ its workspace dep @workspace/api).
# Scoping to these filters skips the docs app, whose fumadocs-mdx postinstall
# needs source files not present at install time. --frozen-lockfile keeps the
# resolution identical to the committed lockfile.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter web... --filter @workspace/api...

EXPOSE 3000
# Source is mounted over /repo at runtime; node_modules from the image are kept
# via an anonymous volume in compose so the install above survives the mount.
WORKDIR /repo/apps/web
ENV NODE_OPTIONS=--disable-warning=DEP0205
# Entrypoint starts the socat forwarders, then execs next dev.
ENTRYPOINT ["sh", "/repo/docker/web-entrypoint.sh"]
