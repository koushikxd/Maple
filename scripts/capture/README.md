# Capture Harness

Run from repo root:

```bash
./scripts/capture/run.sh full
```

The harness starts Postgres, Spring PetClinic, Prometheus, and k6 through Docker
Compose. k6 talks to PetClinic through the Compose service name `app`, and
Prometheus scrapes `app:8080/actuator/prometheus`.

Optional port overrides:

```bash
PETCLINIC_APP_PORT=18080 PETCLINIC_PROMETHEUS_PORT=19090 ./scripts/capture/run.sh full
```

Artifacts:

- `crates/ingest/fixtures/captured/k6-baseline.jsonl`
- `crates/ingest/fixtures/captured/k6-regression.jsonl`
- `crates/ingest/fixtures/captured/prometheus-baseline.json`
- `crates/ingest/fixtures/captured/prometheus-regression.json`

## Large captures

The committed fixtures are budget-capped at 5 MiB per file. To produce large
baseline and regression logs for pipeline or load testing, raise the k6
iteration count and write the output to the gitignored `large/` directory:

```bash
K6_ITERATIONS=20000 CAPTURE_DIR=crates/ingest/fixtures/large ./scripts/capture/run.sh full
```

`CAPTURE_DIR` must be a path inside the repo: the k6 container only mounts the
repo root at `/workspace`, so it cannot write to an external path like `/tmp`.
`crates/ingest/fixtures/large/` is gitignored, and any `CAPTURE_DIR` other than
`crates/ingest/fixtures/captured` skips the fixture-budget validation, so the
large files never land in git.

`K6_ITERATIONS` scales the load roughly linearly (1000 iterations ≈ 3.8 MB per
JSONL file, so 20000 ≈ 76 MB). Raise `maxDuration` in `load.js` if a high
iteration count hits the 5-minute cap before all iterations complete.

Cleanup:

```bash
docker compose -f docker-compose.petclinic.yml down -v --remove-orphans
```

Troubleshooting:

- If PetClinic health times out, inspect `docker compose -f docker-compose.petclinic.yml logs app db`.
- If Prometheus target readiness times out, inspect `http://localhost:9090/api/v1/targets`.
- If k6 fails, inspect `/tmp/k6-baseline.log` or `/tmp/k6-regression.log`.
- The script fails if Prometheus exports contain no samples.
