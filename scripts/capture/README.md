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

Cleanup:

```bash
docker compose -f docker-compose.petclinic.yml down -v --remove-orphans
```

Troubleshooting:

- If PetClinic health times out, inspect `docker compose -f docker-compose.petclinic.yml logs app db`.
- If Prometheus target readiness times out, inspect `http://localhost:9090/api/v1/targets`.
- If k6 fails, inspect `/tmp/k6-baseline.log` or `/tmp/k6-regression.log`.
- The script fails if Prometheus exports contain no samples.
