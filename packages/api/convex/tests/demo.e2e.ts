// Full-pipeline demo, driven end to end and narrated for a live audience.
//
// Everything here is REAL — nothing is faked for the demo:
//   - The Rust worker parses two genuine 4 MB k6 artifacts through the streaming
//     ingest path (DDSketch percentiles + bounded series reducer) over HTTP.
//   - The Convex `reports.analyze` action calls that same live worker, so the
//     verdict is the deterministic Rust engine's output.
//   - The Convex report machinery runs in-process (convex-test): auth, project,
//     run/metric/series persistence, evidence pack, narration fall-back, findings.
//
// Why this is a Vitest spec and not a `tsx` script: the convex-test harness uses
// Vite's `import.meta.glob`, so the in-process backend only loads under Vitest.
// And the report *workflow* runner (`@convex-dev/workflow`) does not advance its
// scheduled steps under convex-test, so we drive the workflow's exact internal
// sequence imperatively (loadAnalysis → analyze → loadPack → narrate → complete),
// identical to `report/workflow.ts`. Only the scheduler wrapper is replaced; every
// step is the real product code.
//
// The filename is `demo.e2e.ts` (no `.test`) on purpose: it falls outside the
// default `convex/**/*.test.ts` suite, so `pnpm test` stays toolchain-free and
// this spec — which spawns the Rust worker via cargo — runs only on demand.
//
// Run it:
//   pnpm demo            (from the repo root)
//   pnpm --filter @workspace/api demo
//
// No OPENAI_API_KEY is required: narration degrades to a deterministic fall-back
// and the report still reaches `ready`. The verdict never depends on the LLM.

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer as createTcpServer } from "node:net";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it } from "vitest";
import { api, internal } from "@/_generated/api";
import type { Id } from "@/_generated/dataModel";
import {
  createTest,
  seedMetric,
  seedProject,
  seedRun,
  seedSeries,
  seedUser,
  type Test,
} from "./harness.helper";

const exec = promisify(execFile);
const ROOT = new URL("../../../..", import.meta.url).pathname;
const BASELINE_FIXTURE = new URL(
  "../../../../crates/ingest/fixtures/captured/k6-baseline.jsonl",
  import.meta.url
);
const REGRESSION_FIXTURE = new URL(
  "../../../../crates/ingest/fixtures/captured/k6-regression.jsonl",
  import.meta.url
);
const BASELINE_COUNT = 3;
const READY_ATTEMPTS = 120;
const READY_INTERVAL_MS = 250;
const WORKER_TIMEOUT_MS = 300_000;

// --- Worker-response shapes (only the fields this demo reads) ---------------

type Stats = {
  count: number;
  p50?: number;
  p95?: number;
  p99?: number;
  mean?: number;
  rate?: number;
  max?: number;
};
type WorkerMetric = {
  name: string;
  kind: "latency" | "throughput" | "errorRate" | "infra";
  unit: string;
  labels: Record<string, string>;
  stats: Stats;
};
type WorkerSeries = {
  metricIndex: number;
  index: number;
  points: { t: number; v: number }[];
};
type IngestOutput = {
  run: {
    source: string;
    startedAt: number;
    endedAt: number;
    summary: { durationMs: number; requestCount: number; errorRate: number };
  };
  metrics: WorkerMetric[];
  series: WorkerSeries[];
  extracts: unknown[];
};
type IngestEnvelope =
  | { ok: true; data: IngestOutput }
  | { ok: false; error: { code: string; message: string; detail?: string } };

// --- Narration ---------------------------------------------------------------

const step = (n: number, label: string) =>
  process.stdout.write(`\n▶ [${n}/6] ${label}\n`);
const ok = (line: string) => process.stdout.write(`  ✓ ${line}\n`);
const info = (line: string) => process.stdout.write(`  · ${line}\n`);

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

// --- Worker process -----------------------------------------------------------

const getFreeAddress = () =>
  new Promise<string>((resolve, reject) => {
    const server = createTcpServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();

      if (typeof address !== "object" || address === null) {
        server.close();
        reject(new Error("failed to allocate local port"));
        return;
      }

      server.close(() => resolve(`127.0.0.1:${address.port}`));
    });
  });

const waitForWorker = async (baseUrl: string) => {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) {
        return;
      }
    } catch {
      // worker still booting
    }

    await wait(READY_INTERVAL_MS);
  }

  throw new Error("worker did not become ready");
};

const startWorker = async () => {
  const addr = await getFreeAddress();
  const baseUrl = `http://${addr}`;
  const cargo = [
    "--quiet",
    "--manifest-path",
    "crates/Cargo.toml",
    "-p",
    "cruize-worker",
  ];

  info("building cruize-worker (first run compiles, can take a minute)…");
  await exec("cargo", ["build", ...cargo], { cwd: ROOT });

  const child = spawn("cargo", ["run", ...cargo], {
    cwd: ROOT,
    env: { ...process.env, CRUIZE_WORKER_ADDR: addr },
    stdio: "ignore",
  });

  await waitForWorker(baseUrl);

  return { baseUrl, child };
};

const stopWorker = (worker: ChildProcess) =>
  new Promise<void>((resolve) => {
    if (worker.killed) {
      resolve();
      return;
    }

    worker.once("exit", () => resolve());
    worker.kill();
    setTimeout(resolve, 1000);
  });

// --- Worker HTTP ingest -------------------------------------------------------

const ingestInline = async (
  baseUrl: string,
  name: string,
  content: string
): Promise<IngestOutput> => {
  const response = await fetch(`${baseUrl}/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      source: "k6",
      name,
      payload: { kind: "inline", content },
    }),
  });
  const envelope = (await response.json()) as IngestEnvelope;

  if (!envelope.ok) {
    throw new Error(`worker ingest failed: ${envelope.error.message}`);
  }

  return envelope.data;
};

const latencyStats = (output: IngestOutput): Stats => {
  const metric = output.metrics.find((item) => item.kind === "latency");

  if (!metric || metric.stats.p95 === undefined) {
    throw new Error("ingest output is missing latency percentiles");
  }

  return metric.stats;
};

// --- Convex seeding -----------------------------------------------------------

// Worker labels are an open `Record<string,string>`; the metrics table keeps a
// structured shape, so arbitrary keys ride in `extra`.
const toLabels = (labels: Record<string, string>) =>
  Object.keys(labels).length === 0 ? {} : { extra: labels };

// Persists one metric, narrowing the worker's union `kind`/`stats` into the
// discriminated input the metrics table expects (each kind pairs with its own
// stats shape). Returns the new metric id.
const seedWorkerMetric = (
  client: Test,
  projectId: Id<"projects">,
  runId: Id<"runs">,
  metric: WorkerMetric
) => {
  const labels = toLabels(metric.labels);
  const { stats } = metric;

  if (metric.kind === "throughput" || metric.kind === "errorRate") {
    return seedMetric(client, projectId, runId, {
      name: metric.name,
      kind: metric.kind,
      labels,
      stats: { count: stats.count, rate: stats.rate ?? 0 },
    });
  }

  if (metric.kind === "infra") {
    return seedMetric(client, projectId, runId, {
      name: metric.name,
      kind: "infra",
      labels,
      stats: { count: stats.count, mean: stats.mean ?? 0, max: stats.max ?? 0 },
    });
  }

  return seedMetric(client, projectId, runId, {
    name: metric.name,
    kind: "latency",
    labels,
    stats: {
      count: stats.count,
      p50: stats.p50,
      p95: stats.p95,
      p99: stats.p99,
      mean: stats.mean,
    },
  });
};

// Seeds a Convex run from the worker's real normalized output: one run row, its
// metrics, and each metric's series, mirroring what `ingest.persist` writes.
const seedRunFromOutput = async (
  client: Test,
  projectId: Id<"projects">,
  name: string,
  output: IngestOutput
): Promise<Id<"runs">> => {
  const runId = await seedRun(client, projectId, {
    name,
    status: "ready",
    startedAt: output.run.startedAt,
  });

  for (const [metricIndex, metric] of output.metrics.entries()) {
    const metricId = await seedWorkerMetric(client, projectId, runId, metric);

    for (const entry of output.series.filter(
      (item) => item.metricIndex === metricIndex
    )) {
      await seedSeries(client, projectId, runId, metricId, {
        index: entry.index,
        points: entry.points,
      });
    }
  }

  return runId;
};

// --- The demo -----------------------------------------------------------------

let worker: { baseUrl: string; child: ChildProcess };

beforeAll(async () => {
  process.stdout.write(
    "\nCruize — full pipeline demo (ingest → analysis → report)\n"
  );
  step(1, "Starting the Rust ingest/analysis worker");
  worker = await startWorker();
  ok(`worker healthy at ${worker.baseUrl}`);
}, WORKER_TIMEOUT_MS);

afterAll(async () => {
  if (worker) {
    await stopWorker(worker.child);
  }
});

it(
  "ingests two real k6 runs, computes the verdict, and persists a ready report",
  async () => {
    const [baselineRaw, regressionRaw] = await Promise.all([
      readFile(BASELINE_FIXTURE, "utf8"),
      readFile(REGRESSION_FIXTURE, "utf8"),
    ]);

    step(2, "Ingesting two real k6 artifacts through the streaming pipeline");
    const baseline = await ingestInline(
      worker.baseUrl,
      "k6-baseline.jsonl",
      baselineRaw
    );
    const candidate = await ingestInline(
      worker.baseUrl,
      "k6-regression.jsonl",
      regressionRaw
    );
    const baseStats = latencyStats(baseline);
    const candStats = latencyStats(candidate);
    ok(
      `baseline:  ${baseline.run.summary.requestCount} reqs, p50=${baseStats.p50?.toFixed(1)}ms p95=${baseStats.p95?.toFixed(1)}ms`
    );
    ok(
      `candidate: ${candidate.run.summary.requestCount} reqs, p50=${candStats.p50?.toFixed(1)}ms p95=${candStats.p95?.toFixed(1)}ms`
    );
    const p95Delta =
      ((candStats.p95 ?? 0) - (baseStats.p95 ?? 0)) / (baseStats.p95 ?? 1);
    info(`measured p95 shift: ${(p95Delta * 100).toFixed(1)}%`);
    expect(baseline.run.summary.requestCount).toBeGreaterThan(0);
    expect(candidate.metrics.length).toBeGreaterThan(0);

    step(3, "Seeding auth, project, and the parsed runs into Convex");
    const t = createTest();
    const owner = await seedUser(t, {
      name: "Demo",
      email: "demo@example.test",
    });
    const projectId = await seedProject(owner.client, owner.user._id, {
      name: "PetClinic",
      slug: "petclinic-demo",
    });
    const baselineIds: Id<"runs">[] = [];

    for (let index = 0; index < BASELINE_COUNT; index += 1) {
      baselineIds.push(
        await seedRunFromOutput(
          owner.client,
          projectId,
          `baseline healthy ${index}`,
          baseline
        )
      );
    }

    const candidateId = await seedRunFromOutput(
      owner.client,
      projectId,
      "candidate regression",
      candidate
    );
    ok(`project seeded with ${baselineIds.length} baselines + 1 candidate`);

    // Point the Convex analyze action at the live worker so the verdict is the
    // real engine's output. This action runs in Node and POSTs to /analyze — it
    // is not subject to the worker's artifact-fetch SSRF guard.
    process.env.CRUIZE_WORKER_URL = worker.baseUrl;

    step(4, "Starting the report and running deterministic analysis");
    const started = await owner.client.mutation(api.reports.start, {
      projectId,
      runId: candidateId,
      baselineIds,
    });
    const ids = { jobId: started.jobId, reportId: started.reportId };
    const analysisArgs = {
      projectId,
      runId: candidateId,
      baselineIds,
      reportId: started.reportId,
    };

    await owner.client.query(internal.reports.loadAnalysis, analysisArgs);
    const analyzed = await owner.client.action(
      internal.reports.analyze,
      analysisArgs
    );

    if (!analyzed.ok) {
      throw new Error(`analysis failed: ${analyzed.error.message}`);
    }

    ok(`engine verdict: ${analyzed.result.verdict.toUpperCase()}`);
    info(`title: ${analyzed.result.title}`);

    step(5, "Assembling evidence, narrating, and writing the report");
    const pack = await owner.client.query(internal.reports.loadPack, {
      result: analyzed.result,
    });
    const narrated = await owner.client.action(
      internal.report.narrate.narrate,
      {
        result: analyzed.result,
        pack,
      }
    );
    const completion = await owner.client.mutation(internal.reports.complete, {
      ...ids,
      result: narrated,
    });
    ok(`report written: ${completion.findingIds.length} findings persisted`);

    step(6, "Reading back the persisted report");
    let status = "generating";

    for (let attempt = 0; attempt < READY_ATTEMPTS; attempt += 1) {
      const view = await owner.client.query(api.reports.status, {
        reportId: started.reportId,
      });
      status = view.status;

      if (status !== "generating") {
        break;
      }

      await wait(READY_INTERVAL_MS);
    }

    const detail = await owner.client.query(api.reports.get, {
      reportId: started.reportId,
    });
    ok(`report status: ${detail.report.status}`);
    ok(`report verdict: ${detail.report.verdict?.toUpperCase() ?? "—"}`);
    ok(`findings: ${detail.findings.length}`);

    for (const finding of detail.findings) {
      info(`[${finding.severity}] ${finding.title}`);
    }

    expect(detail.report.status).toBe("ready");
    expect(detail.report.verdict).toBe(analyzed.result.verdict);
    expect(detail.findings.length).toBeGreaterThan(0);

    process.stdout.write(
      "\n✓ demo complete — engine verdict matched the persisted report.\n\n"
    );
  },
  WORKER_TIMEOUT_MS
);
