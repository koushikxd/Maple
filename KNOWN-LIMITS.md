# Known limits

Issues found while exercising the ingest → analysis → report pipeline against
large, realistic inputs. **The overriding requirement for all of these: the
pipeline must handle production workloads.** Real k6 / load-test artifacts are
large (1000 RPS × 5 min ≈ 300k points; sustained runs reach millions) and arrive
concurrently. Anything below is a gap between "works on a demo file" and "works
in production," and should be treated as such.

---

## 1. k6 text buffer is streamed; the point vectors are still O(N)

The dominant 1–2 GB decompressed-text buffer is gone: `parse_k6_streaming`
(`crates/ingest/src/k6.rs`) reads the artifact line-by-line from a `BufRead`, and
the worker (`crates/worker/src/route.rs`) sniffs gzip by magic bytes and inflates
lazily through a `LimitedReader` (a per-read decompressed-size guard, separate
from the compressed `MAX_ARTIFACT_BYTES` transfer cap). Peak RSS is now bounded by
*point count*, not raw text size.

- **Remaining:** the per-point vectors (`latencies`, the three `Point` vecs) are
  still O(N) — a 2M-point file still holds those in memory. Bounding them to
  O(output) (t-digest for percentiles + incremental/LTTB downsample for the
  stored series) is a separate, deferred optimization.
- **Note:** prometheus is intentionally not streamed (it parses the whole body
  via `serde_json::from_slice`); only k6 line-streams.

## 2. Worker is a single, un-scaled process (production blocker)

One worker process, no queue, no concurrency limit, no horizontal scaling.
`MAX_REQUEST_BYTES` caps a single request but nothing caps *concurrent* ones.

- **Risk:** N simultaneous large ingests stack N working sets in one process →
  OOM / latency collapse under burst load. This is the opposite of Convex, whose
  actions fan out — so the part we offloaded to the worker is now the bottleneck.
- **Fix:** make ingest async + durable. Upload returns immediately; ingest runs
  through a queue with bounded worker concurrency (the report path already uses
  `@convex-dev/workflow` — ingest can adopt the same model), and/or run multiple
  worker replicas behind it.

## 3. Analysis needs a baseline *population*, not a single run

`crates/analysis/src/gate.rs`: a metric comparison requires
`baseline_values.len() >= MIN_SAMPLES (3)` (line ~178). With fewer than 3
baseline runs it returns `InsufficientSamples` → the whole report is
`Inconclusive` with low confidence — even when the candidate is plainly a large
regression. The Welch t-test (`p_value_for`) needs a baseline distribution.

- **Observed:** candidate ~3× baseline latency + 4× error rate still reported
  "inconclusive — candidate stayed within the baseline envelope," purely because
  there was one baseline run.
- **Decided (this session):** the product requires ≥3 baselines. `assertRuns`
  (`packages/api/convex/report/jobs.report.ts`) now rejects a report start with
  fewer than `MIN_BASELINES` (3) or more than `MAX_BASELINES` (8) up front,
  instead of silently producing an inconclusive verdict. Single-baseline
  comparison is out of scope.

## 4. Time-series downsampling method is provisional

`crates/ingest/src/summary.rs::downsample` reduces a metric's stored series to
`MAX_SERIES_CHUNKS × MAX_POINTS_PER_SERIES` (128 × 256 = 32,768) points by
**bucket-mean** before chunking. This bounds storage and is what unblocked
large-file ingest (statistics are
computed from the full point set *before* downsampling, so reported numbers are
unaffected — only the stored trend line is reduced).

- **Caveat:** bucket-mean flattens tails. It is fine for a display trend line,
  but **must not** be the input to any tail-sensitive analysis (p95/p99 spread,
  spike/anomaly detection). Today the verdict reads `stats`, not the series, so
  this is safe — but it is a latent trap if analysis ever starts consuming the
  stored series.
- **Decide:** confirm bucket-mean is acceptable, or switch to a tail-preserving
  method (per-bucket max/p95, or LTTB for chart fidelity).

## 5. Series-storage caps are coupled and only narrowly headroomed

The worker's `MAX_SERIES_CHUNKS` (128, per metric) and the Convex
`MAX_SERIES_CHUNKS` (512, across all metrics) must stay consistent:
`output.series.length` counts chunks across **all** metrics, and the k6 adapter
emits 3 series/run, so the real bound is 3 × 128 = 384 chunks; 512 is the
headroom. The two constants share a name but live in two repos (Rust + Convex)
with no shared source of truth — easy to drift. **Adapters that emit more metrics
will blow the Convex cap.** Consider deriving the Convex cap from the worker's
guarantee, or centralizing the constants.

---

## Deferred decisions (documented, not yet built)

- **Durable async ingest — deferred.** `ingest:upload` is still a single Convex
  action that calls the worker synchronously and waits for the response. A Convex
  action has a ~10-minute wall-clock limit, so a worst-case multi-minute fetch +
  parse of a 1–2 GB artifact can run up against it, and the upload is not
  resumable if it fails partway. The fix (decision deferred to a follow-up) is the
  same async + durable model #2 describes: upload returns immediately and ingest
  runs through `@convex-dev/workflow` with bounded worker concurrency. Not built
  this session — streaming (#1) was the prerequisite and landed first.

## Resolved this session (kept in tree)

- **gzip upload contract.** Artifacts are gzip-compressed before upload; the
  worker sniffs the gzip magic bytes and inflates lazily (#1). The upload caps —
  Convex `MAX_UPLOAD_BYTES` (`packages/api/convex/ingest.ts`) and client
  `MAX_BYTES` (`apps/web/components/upload/schema.ts`), kept equal at 250 MiB —
  apply to the **compressed** blob, which is what lets a 1–2 GB raw artifact fit.
  The real raw ceiling is the worker's decompressed-size guard (#1).
- **Upload throw-gap — fixed.** `toIngestResult` (`packages/api/convex/ingest.ts`)
  used to throw for `config | contentType | json | schema` worker-error kinds,
  leaving no artifact record. It now maps **every** kind through `toIngestError`,
  so a failed ingest always persists a sanitized `failed` artifact.

- **64MB Convex action OOM on upload — fixed.** `ingest:upload` no longer buffers
  the artifact into the action heap (`getBlobText` removed). It hands the worker a
  signed `ctx.storage.getUrl()` (`kind: "url"`) and the worker streams the file
  itself.
  - **Local-dev caveat:** the worker's SSRF guard
    (`crates/worker/src/route.rs::is_public_addr`) rejects loopback/private hosts,
    so the worker cannot fetch a *local* Convex storage URL (`127.0.0.1`). In
    production this is a non-issue — Convex storage URLs are public. Local
    large-file ingest is therefore not exercisable against the loopback backend
    without a deploy; do not weaken the SSRF guard to work around it.
- **64MB Convex action OOM on ingest response — fixed** by the downsampling in #4
  (response went from ~600k raw points to a bounded series).
