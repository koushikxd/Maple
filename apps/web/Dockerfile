# Next.js web app, dev mode (next dev --turbopack with hot reload).
#
# Build context is the repo root. Source is bind-mounted at runtime (see
# docker-compose.dev.yml); this image only bakes the installed dependencies so
# the first boot does not pay an install on every `up`.

FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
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
# Run next directly (not via the dev script) so we can bind 0.0.0.0 cleanly.
WORKDIR /repo/apps/web
ENV NODE_OPTIONS=--disable-warning=DEP0205
CMD ["pnpm", "exec", "next", "dev", "--turbopack", "--hostname", "0.0.0.0", "--port", "3000"]
