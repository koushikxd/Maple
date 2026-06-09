#!/usr/bin/env sh
# Forward container-local localhost:3210/3211 to the Convex backend, then run
# next dev. This lets a single NEXT_PUBLIC_CONVEX_URL value (http://localhost...,
# which the browser needs) also work for Next.js server-side fetches, which run
# inside this container where plain localhost would otherwise hit nothing.
set -e

CONVEX_HOST="${CONVEX_BACKEND_HOST:-convex-backend}"

socat TCP-LISTEN:3210,fork,reuseaddr "TCP:${CONVEX_HOST}:3210" &
socat TCP-LISTEN:3211,fork,reuseaddr "TCP:${CONVEX_HOST}:3211" &

exec pnpm exec next dev --turbopack --hostname 0.0.0.0 --port 3000
