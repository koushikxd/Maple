import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  k6Quickpizza,
  prometheusQueryRange,
} from "../packages/api/convex/fixtures/ingest.fixture";

const exec = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;

const EXPORTS = [
  {
    name: "k6Quickpizza",
    source: "k6",
    fixture: "crates/ingest/fixtures/k6/quickpizza.jsonl",
    artifact: "quickpizza.jsonl",
  },
  {
    name: "prometheusQueryRange",
    source: "prometheus",
    fixture: "crates/ingest/fixtures/prometheus/query-range.json",
    artifact: "query-range.json",
  },
] as const;

const normalize = (value: unknown) => JSON.stringify(value);

const exportFixture = async (item: (typeof EXPORTS)[number]) => {
  const { stdout } = await exec(
    "cargo",
    [
      "run",
      "--quiet",
      "--manifest-path",
      "crates/Cargo.toml",
      "-p",
      "cruize-ingest",
      "--bin",
      "export",
      "--",
      item.source,
      item.fixture,
      item.artifact,
    ],
    { cwd: ROOT }
  );

  return JSON.parse(stdout) as unknown;
};

const FIXTURES = {
  k6Quickpizza,
  prometheusQueryRange,
};

const main = async () => {
  for (const item of EXPORTS) {
    const actual = await exportFixture(item);
    const expected = FIXTURES[item.name];

    if (normalize(actual) !== normalize(expected)) {
      throw new Error(`${item.name} no longer matches Rust ingest output`);
    }
  }

  console.log("checked Rust ingest fixtures against API contract fixtures");
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
