import { readFile } from "node:fs/promises";
import { join } from "node:path";

type Json = {
  scripts?: Record<string, string>;
  exports?: Record<string, unknown>;
};

const ROOT = new URL("..", import.meta.url).pathname;

const readJson = async (path: string) =>
  JSON.parse(await readFile(path, "utf8")) as Json;

const requireScript = (
  pkg: Json,
  file: string,
  script: string,
  expected: string
) => {
  const actual = pkg.scripts?.[script];

  if (actual !== expected) {
    throw new Error(`${file} script ${script} must be "${expected}"`);
  }
};

const requireExport = (pkg: Json, file: string, key: string) => {
  if (!(pkg.exports && key in pkg.exports)) {
    throw new Error(`${file} must export ${key}`);
  }
};

const main = async () => {
  const root = await readJson(join(ROOT, "package.json"));
  const api = await readJson(join(ROOT, "packages/api/package.json"));
  const web = await readJson(join(ROOT, "apps/web/package.json"));

  requireScript(
    root,
    "package.json",
    "test",
    "pnpm --filter @workspace/api test && pnpm --filter web test"
  );
  requireScript(
    root,
    "package.json",
    "test:smoke",
    "pnpm --filter @workspace/api test:smoke && pnpm --filter web test:smoke"
  );
  requireScript(
    root,
    "package.json",
    "test:integration",
    "pnpm --filter @workspace/api test:integration && pnpm --filter web test:integration"
  );
  requireScript(
    root,
    "package.json",
    "validate:contracts",
    "tsx scripts/check-api-contracts.ts"
  );
  requireScript(
    root,
    "package.json",
    "validate:imports",
    "tsx scripts/check-web-imports.ts"
  );
  requireScript(
    root,
    "package.json",
    "validate:corpus",
    "tsx scripts/check-validation-corpus.ts"
  );
  requireScript(
    root,
    "package.json",
    "validate:custom",
    "pnpm validate:contracts && pnpm validate:imports && pnpm validate:corpus"
  );

  requireScript(api, "packages/api/package.json", "test", "vitest run");
  requireScript(
    api,
    "packages/api/package.json",
    "test:smoke",
    "vitest run convex/tests/grid.test.ts"
  );
  requireScript(
    api,
    "packages/api/package.json",
    "test:integration",
    "vitest run convex/tests/grid.test.ts"
  );
  requireScript(
    api,
    "packages/api/package.json",
    "validate:contracts",
    "tsx ../../scripts/check-api-contracts.ts"
  );
  requireExport(api, "packages/api/package.json", "./api");
  requireExport(api, "packages/api/package.json", "./model");

  requireScript(web, "apps/web/package.json", "test", "vitest run");
  requireScript(
    web,
    "apps/web/package.json",
    "test:smoke",
    "vitest run app/page.test.tsx"
  );
  requireScript(
    web,
    "apps/web/package.json",
    "test:integration",
    "vitest run app/page.test.tsx"
  );
  requireScript(
    web,
    "apps/web/package.json",
    "validate:imports",
    "tsx ../../scripts/check-web-imports.ts"
  );

  console.log(
    "checked API, web, smoke, integration, and custom validation commands"
  );
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
