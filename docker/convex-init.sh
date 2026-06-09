#!/usr/bin/env sh
# One-shot Convex bootstrap for the dev stack:
#   1. push functions to the self-hosted backend
#   2. set deployment env vars (auth secret, worker URL, OpenAI key)
#   3. seed the demo project
#
# Targets the self-hosted backend via CONVEX_SELF_HOSTED_URL +
# CONVEX_SELF_HOSTED_ADMIN_KEY (set in compose). Idempotent: safe to re-run on
# every `up`.
set -e

cd /repo/packages/api

echo "==> Pushing Convex functions to ${CONVEX_SELF_HOSTED_URL}"
pnpm exec convex deploy -y

echo "==> Setting deployment env vars"
pnpm exec convex env set SITE_URL "${SITE_URL:-http://localhost:3000}"
pnpm exec convex env set BETTER_AUTH_SECRET "${BETTER_AUTH_SECRET}"
pnpm exec convex env set MAPLE_WORKER_URL "${MAPLE_WORKER_URL:-http://worker:4001}"
if [ -n "${OPENAI_API_KEY}" ]; then
  pnpm exec convex env set OPENAI_API_KEY "${OPENAI_API_KEY}"
fi

echo "==> Seeding demo project"
DEMO_PROJECT_ID=$(pnpm exec convex run seed:demo 2>/dev/null | tr -d '"' | tr -d '[:space:]')
echo "    demo project id: ${DEMO_PROJECT_ID}"

echo "==> Convex bootstrap complete"
