import { execFile, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;
const ADDR = "127.0.0.1:4017";
const BASE_URL = `http://${ADDR}`;

type Json = Record<string, unknown>;

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const request = async (path: string, init?: RequestInit): Promise<Json> => {
  const response = await fetch(`${BASE_URL}${path}`, init);
  const body = (await response.json()) as Json;

  if (!response.ok) {
    throw new Error(
      `${path} returned ${response.status}: ${JSON.stringify(body)}`
    );
  }

  return body;
};

const waitForWorker = async () => {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await request("/health");
      return;
    } catch {
      await wait(500);
    }
  }

  throw new Error("worker did not become ready");
};

const postJson = (path: string, body: unknown) =>
  request(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

const main = async () => {
  await exec(
    "cargo",
    [
      "build",
      "--quiet",
      "--manifest-path",
      "crates/Cargo.toml",
      "-p",
      "cruize-worker",
    ],
    { cwd: ROOT }
  );

  const worker = spawn(
    "cargo",
    [
      "run",
      "--quiet",
      "--manifest-path",
      "crates/Cargo.toml",
      "-p",
      "cruize-worker",
    ],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        CRUIZE_WORKER_ADDR: ADDR,
      },
      stdio: "ignore",
    }
  );

  try {
    await waitForWorker();

    const fixture = await readFile(
      new URL("../crates/ingest/fixtures/k6/quickpizza.jsonl", import.meta.url),
      "utf8"
    );
    const analysis = JSON.parse(
      (
        await exec(
          "cargo",
          [
            "run",
            "--quiet",
            "--manifest-path",
            "crates/Cargo.toml",
            "-p",
            "cruize-analysis",
            "--bin",
            "export",
          ],
          { cwd: ROOT }
        )
      ).stdout
    ) as Json;
    const health = await request("/health");
    const ingest = await postJson("/ingest", {
      source: "k6",
      name: "quickpizza.jsonl",
      payload: {
        kind: "fixture",
        content: fixture,
      },
    });
    const analyze = await postJson("/analyze", analysisRequest());
    const ingestData = ingest.data as Json;
    const run = ingestData.run as Json;
    const metrics = ingestData.metrics as unknown[];
    const extracts = ingestData.extracts as unknown[];
    const analysisData = analyze.data as Json;

    console.log(`health=${health.status}`);
    console.log(`ingestStatus=${ingest.ok === true ? "ok" : "error"}`);
    console.log(`source=${(run.source as string | undefined) ?? "unknown"}`);
    console.log(`metricCount=${metrics.length}`);
    console.log(`extractCount=${extracts.length}`);
    console.log(`analyzeStatus=${analyze.ok === true ? "ok" : "error"}`);
    console.log(
      `verdict=${(analysisData.verdict as string | undefined) ?? "unknown"}`
    );

    if (analysisData.verdict !== (analysis.verdict as string)) {
      throw new Error(
        "worker analysis verdict differs from exported analysis fixture"
      );
    }
  } finally {
    worker.kill();
  }
};

const analysisRequest = () => ({
  baselines: [
    run("baseline_1", 1_779_876_000_000, [118, 121, 119, 122, 120, 121], 10, 0),
    run(
      "baseline_2",
      1_779_876_001_000,
      [119, 120, 118, 121, 122, 120],
      10.2,
      0
    ),
    run(
      "baseline_3",
      1_779_876_002_000,
      [120, 122, 119, 121, 118, 120],
      9.9,
      0
    ),
  ],
  candidate: run(
    "candidate",
    1_779_876_060_000,
    [120, 121, 180, 182, 185, 188, 190, 192],
    8,
    0
  ),
});

const run = (
  runId: string,
  startedAt: number,
  latencies: readonly number[],
  throughput: number,
  errorRate: number
) => ({
  runId,
  source: "k6",
  startedAt,
  endedAt: startedAt + latencies.length * 1000,
  metrics: [
    {
      name: "http_req_duration",
      kind: "latency",
      unit: "ms",
      labels: {},
      stats: {
        count: latencies.length,
        p50: percentile(latencies, 50),
        p95: percentile(latencies, 95),
        p99: percentile(latencies, 99),
        mean: mean(latencies),
      },
    },
    {
      name: "http_reqs",
      kind: "throughput",
      unit: "req/s",
      labels: {},
      stats: {
        count: latencies.length,
        rate: throughput,
      },
    },
    {
      name: "http_req_failed",
      kind: "errorRate",
      unit: "ratio",
      labels: {},
      stats: {
        count: latencies.length,
        rate: errorRate,
      },
    },
  ],
  series: [
    {
      metricIndex: 0,
      index: 0,
      points: latencies.map((value, index) => ({
        t: startedAt + index * 1000,
        v: value,
      })),
    },
  ],
});

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const percentile = (values: readonly number[], p: number) => {
  const sorted = [...values].sort((left, right) => left - right);
  const rank = (p / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  const lowerValue = sorted[lower];
  const upperValue = sorted[upper];

  if (lowerValue === undefined || upperValue === undefined) {
    throw new Error("cannot compute percentile for empty values");
  }

  if (lower === upper) {
    return lowerValue;
  }

  return lowerValue + (upperValue - lowerValue) * (rank - lower);
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
