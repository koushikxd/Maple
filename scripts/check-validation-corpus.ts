import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";

type Budget = {
  root: string;
  label: string;
  total: number;
  largest: number;
};

const ROOT = new URL("..", import.meta.url).pathname;
const MIB = 1024 * 1024;

const BUDGETS = [
  {
    root: "crates/ingest/fixtures",
    label: "ingest fixtures",
    total: 50 * MIB,
    largest: 5 * MIB,
  },
  {
    root: "crates/analysis/fixtures",
    label: "analysis fixtures",
    total: 20 * MIB,
    largest: 5 * MIB,
  },
  {
    root: "packages/api/convex/fixtures",
    label: "worker and API contract fixtures",
    total: 10 * MIB,
    largest: 5 * MIB,
  },
] as const satisfies readonly Budget[];

const REQUIRED_WORKER_FIXTURES = [
  "worker/analyze-request.json",
  "worker/analyze-response.json",
  "worker/finding-evidence.json",
  "worker/ingest-k6-captured-response.json",
  "worker/ingest-prometheus-captured-response.json",
  "worker/ingest-request.json",
  "worker/normalized-run.json",
  "worker/report-job.json",
] as const;

const REQUIRED_ANALYSIS_TESTS = [
  "good_vs_good_input_passes",
  "known_baseline_and_candidate_with_real_regression_fails",
  "noisy_but_fine_input_passes",
  "cold_start_noise_does_not_trigger_regression",
  "error_cluster_cites_metric_evidence",
  "db_latency_spike_correlates_without_causal_language",
  "memory_pressure_appears_as_correlated_evidence",
  "cpu_pressure_appears_as_correlated_evidence",
  "missing_prometheus_degrades_to_k6_only_verdict",
  "partial_k6_returns_bounded_inconclusive_verdict",
  "sparse_series_does_not_panic_or_fabricate_evidence",
] as const;

const optionalFiles = new Set(["crates/analysis/fixtures"]);

const main = async () => {
  for (const budget of BUDGETS) {
    await assertBudget(budget);
  }

  await assertWorkerFixtures();
  await assertAnalysisTests();

  console.log("checked validation corpus fixture inventory and budgets");
};

const assertBudget = async (budget: Budget) => {
  const files = await collectFiles(budget.root);
  let total = 0;
  let largest = { path: "", size: 0 };

  for (const file of files) {
    const size = (await stat(join(ROOT, file))).size;

    total += size;

    if (size > largest.size) {
      largest = { path: file, size };
    }
  }

  if (total > budget.total || largest.size > budget.largest) {
    throw new Error(
      `${budget.label} exceeded budget: total=${total}, largest=${largest.size} ${largest.path}`
    );
  }

  console.log(
    `${budget.label}: total=${total}, largest=${largest.size} ${largest.path}`
  );
};

const assertWorkerFixtures = async () => {
  const actual = new Set(await collectFiles("packages/api/convex/fixtures"));

  for (const fixture of REQUIRED_WORKER_FIXTURES) {
    const path = `packages/api/convex/fixtures/${fixture}`;

    if (!actual.has(path)) {
      throw new Error(`missing worker/API fixture ${path}`);
    }

    JSON.parse(await readFile(join(ROOT, path), "utf8"));
  }
};

const assertAnalysisTests = async () => {
  const gate = await readFile(
    join(ROOT, "crates/analysis/src/gate.rs"),
    "utf8"
  );

  for (const name of REQUIRED_ANALYSIS_TESTS) {
    if (!gate.includes(`fn ${name}`)) {
      throw new Error(`missing analysis scenario test ${name}`);
    }
  }
};

const collectFiles = async (path: string): Promise<string[]> => {
  const absolute = join(ROOT, path);

  try {
    const stats = await stat(absolute);

    if (!stats.isDirectory()) {
      return [path];
    }
  } catch (error) {
    if (optionalFiles.has(path)) {
      return [];
    }

    throw error;
  }

  const entries = await readdir(absolute, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const child = join(path, entry.name);

      return entry.isDirectory() ? collectFiles(child) : [child];
    })
  );

  return files.flat().map((file) => relative(ROOT, join(ROOT, file)));
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
