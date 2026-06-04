import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;

type Command = {
  label: string;
  command: string;
  args: readonly string[];
};

const COMMANDS = [
  {
    label: "ingest fixtures",
    command: "pnpm",
    args: ["exec", "tsx", "scripts/check-ingest-fixtures.ts"],
  },
  {
    label: "analysis fixture",
    command: "pnpm",
    args: ["exec", "tsx", "scripts/check-analysis-contract.ts"],
  },
  {
    label: "worker smoke",
    command: "pnpm",
    args: ["exec", "tsx", "scripts/worker-smoke.ts"],
  },
  {
    label: "upload ingest E2E",
    command: "pnpm",
    args: [
      "--filter",
      "@workspace/api",
      "exec",
      "tsx",
      "../../scripts/upload-ingest-e2e.ts",
    ],
  },
  {
    label: "API contract tests",
    command: "pnpm",
    args: [
      "--filter",
      "@workspace/api",
      "exec",
      "vitest",
      "run",
      "convex/tests/contract.test.ts",
      "convex/tests/worker.contract.test.ts",
    ],
  },
] as const satisfies readonly Command[];

const run = async (step: Command) => {
  console.log(`contract-e2e: ${step.label}`);

  const { stderr, stdout } = await exec(step.command, [...step.args], {
    cwd: ROOT,
  });

  if (stdout.length > 0) {
    process.stdout.write(stdout);
  }

  if (stderr.length > 0) {
    process.stderr.write(stderr);
  }
};

const main = async () => {
  for (const command of COMMANDS) {
    await run(command);
  }

  console.log("contract-e2e: complete");
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
