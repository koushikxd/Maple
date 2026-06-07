#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "$0")/common.sh"
trap cleanup EXIT

mode="${1:-full}"

case "$mode" in
  full | baseline | regression) ;;
  *)
    echo "usage: $0 [full|baseline|regression]" >&2
    exit 2
    ;;
esac

mkdir -p "$CAPTURE_DIR"

log_step "preparing Spring PetClinic source"
if [[ ! -d "$PETCLINIC_DIR/.git" ]]; then
  rm -rf "$PETCLINIC_DIR"
  git clone --depth 1 https://github.com/spring-projects/spring-petclinic.git "$PETCLINIC_DIR"
fi

if ! rg -q "micrometer-registry-prometheus" "$PETCLINIC_DIR/pom.xml"; then
  perl -0pi -e 's|(<artifactId>spring-boot-starter-actuator</artifactId>\s*</dependency>\s*)|$1    <dependency>\n      <groupId>io.micrometer</groupId>\n      <artifactId>micrometer-registry-prometheus</artifactId>\n    </dependency>\n|s' "$PETCLINIC_DIR/pom.xml"
fi

log_step "starting Docker Compose services"
compose up -d db app prometheus

log_step "waiting for PetClinic health"
wait_for "http://localhost:${PETCLINIC_APP_PORT}/actuator/health" "PetClinic health"

log_step "waiting for PetClinic Prometheus endpoint"
wait_for "http://localhost:${PETCLINIC_APP_PORT}/actuator/prometheus" "PetClinic Prometheus endpoint"

log_step "waiting for Prometheus readiness"
wait_for "http://localhost:${PETCLINIC_PROMETHEUS_PORT}/-/ready" "Prometheus readiness"

log_step "waiting for Prometheus to scrape PetClinic"
wait_for_prometheus_target

run_k6() {
  local target="$1"
  local out="$2"

  log_step "running k6 ${target}"
  rm -f "$out"
  local rel_out="${out#"$ROOT/"}"
  compose run --rm \
    -e MODE="$target" \
    -e PETCLINIC_URL="http://app:8080" \
    ${K6_ITERATIONS:+-e K6_ITERATIONS="$K6_ITERATIONS"} \
    k6 \
    run --out "json=/workspace/${rel_out}" \
    /workspace/scripts/capture/load.js \
    >/tmp/k6-"$target".log 2>&1

  test -s "$out"
}

export_prometheus() {
  local target="$1"
  local start="$2"
  local end="$3"
  local out="$4"

  log_step "exporting Prometheus ${target}"
  curl -G -fsS "http://localhost:${PETCLINIC_PROMETHEUS_PORT}/api/v1/query_range" \
    --data-urlencode 'query={job="petclinic"}' \
    --data-urlencode "start=${start}" \
    --data-urlencode "end=${end}" \
    --data-urlencode "step=15s" \
    > "$out"

  test -s "$out"
  if rg -q '"result":\[\]' "$out"; then
    echo "Prometheus export ${out} contains no samples" >&2
    return 1
  fi
}

capture_one() {
  local target="$1"
  local started_at
  local ended_at

  started_at="$(($(date -u +%s) - 30))"
  run_k6 "$target" "$CAPTURE_DIR/k6-${target}.jsonl"
  sleep 10
  ended_at="$(($(date -u +%s) + 5))"

  export_prometheus "$target" "$started_at" "$ended_at" "$CAPTURE_DIR/prometheus-${target}.json"
}

case "$mode" in
  full)
    capture_one baseline
    capture_one regression
    ;;
  baseline)
    capture_one baseline
    ;;
  regression)
    capture_one regression
    ;;
esac

if [[ "$CAPTURE_DIR" == "$ROOT/crates/ingest/fixtures/captured" ]]; then
  log_step "validating captured fixture budget"
  cargo test --manifest-path "$ROOT/crates/Cargo.toml" -p maple-ingest captured_budget_should_stay_bounded -- --nocapture
fi

log_step "capture complete"
