#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PETCLINIC_DIR="${PETCLINIC_DIR:-/tmp/spring-petclinic}"
CAPTURE_DIR="${CAPTURE_DIR:-$ROOT/crates/ingest/fixtures/captured}"
PETCLINIC_APP_PORT="${PETCLINIC_APP_PORT:-8080}"
PETCLINIC_PROMETHEUS_PORT="${PETCLINIC_PROMETHEUS_PORT:-9090}"
PETCLINIC_POSTGRES_PORT="${PETCLINIC_POSTGRES_PORT:-5432}"
STAMP="2026-05-27T10:00:00Z"

compose() {
  docker compose -f "$ROOT/docker-compose.petclinic.yml" "$@"
}

cleanup() {
  compose down -v --remove-orphans >/dev/null 2>&1 || true
}

log_step() {
  printf '==> %s\n' "$*"
}

wait_for() {
  local url="$1"
  local label="${2:-$url}"
  local max_attempts="${3:-240}"
  local attempts=0
  until curl -fsS "$url" >/dev/null; do
    attempts=$((attempts + 1))
    if [[ $attempts -gt $max_attempts ]]; then
      echo "timed out waiting for $label at $url" >&2
      return 1
    fi
    sleep 2
  done
}

wait_for_prometheus_target() {
  local attempts=0
  until curl -fsS "http://localhost:${PETCLINIC_PROMETHEUS_PORT}/api/v1/targets" \
    | rg -q '"job":"petclinic".*"health":"up"|"health":"up".*"job":"petclinic"'; do
    attempts=$((attempts + 1))
    if [[ $attempts -gt 120 ]]; then
      echo "timed out waiting for Prometheus target petclinic to be up" >&2
      curl -fsS "http://localhost:${PETCLINIC_PROMETHEUS_PORT}/api/v1/targets" >&2 || true
      return 1
    fi
    sleep 2
  done
}
