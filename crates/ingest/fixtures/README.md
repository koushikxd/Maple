# Ingest Fixtures

These fixtures validate parser compatibility with documented source formats. They are not proof of a real regression.

## Sources

- `k6/quickpizza.jsonl` follows the k6 JSON output line format documented at https://grafana.com/docs/k6/latest/results-output/real-time/json/.
- `jmeter/default.csv` follows the JMeter CSV log format documented at https://jmeter.apache.org/usermanual/listeners.html#csvlogformat.
- `prometheus/query-range.json` follows the Prometheus `query_range` matrix response documented at https://prometheus.io/docs/prometheus/latest/querying/api/.

## Notes

- k6 JSON output is newline-delimited JSON. Each line is either a `Metric` declaration or a `Point`.
- JMeter CSV output is configurable. This fixture uses the documented timing and status fields needed for a first parser.
- Prometheus sample values are strings by API contract.
