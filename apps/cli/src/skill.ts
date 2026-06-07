import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { err, ResultAsync } from "neverthrow";
import { getFlag } from "./args";
import { toError } from "./redact";
import type { CliError, CommandResult } from "./types";

export const MAPLE_SKILL = `---
name: maple-cli
description: Guides coding agents through the Maple CLI report and evidence workflow. Use when fetching Maple reports, inspecting findings, tracing regressions to source code, or running \`maple\` commands non-interactively.
---

# Maple CLI

## Quick Start

Always request JSON:

\`\`\`bash
maple projects list --json
maple search reports --project <projectId> --json
maple search report <reportId> --project <projectId> --json
\`\`\`

If output is piped, the CLI also emits JSON automatically:

\`\`\`bash
maple findings list --project <projectId> --status open | cat
\`\`\`

## Report Workflow

1. List projects:

\`\`\`bash
maple projects list --json
\`\`\`

2. Find reports for the project:

\`\`\`bash
maple search reports --project <projectId> --json
\`\`\`

3. Read a report with findings and cited evidence:

\`\`\`bash
maple search report <reportId> --project <projectId> --json
\`\`\`

4. Inspect open findings:

\`\`\`bash
maple search findings --project <projectId> --status open --json
\`\`\`

5. Pull supporting traces and raw extracts:

\`\`\`bash
maple search steps <jobId> --project <projectId> --json
maple search extracts --project <projectId> --text "<metric or endpoint>" --json
maple search artifact <artifactId> --project <projectId> --json
\`\`\`

## Rules

- Do not call \`assistant.ask\`. The CLI intentionally excludes chat.
- Treat verdicts and metrics as deterministic backend output. Do not recompute them.
- Use cited \`evidence\` ids and highlights to guide code inspection.
- Never print or store raw credentials. \`secrets get\` returns fingerprints only.
- If login fails with an auth-plugin message, report that the Better Auth one-time-token route is missing.
`;

const DEFAULT_TARGET = ".agents/skills/maple-cli/SKILL.md";

const view = (path: string): CommandResult => ({
  title: "Skill Install",
  data: {
    path,
    skill: "maple-cli",
  },
});

export const installSkill = (
  parts: readonly string[]
): ResultAsync<CommandResult, CliError> => {
  const verb = parts[1];
  if (verb !== "install") {
    return ResultAsync.fromSafePromise(
      Promise.resolve(
        err({
          code: "usage" as const,
          message: "Use `maple skills install [--path <target>]`.",
        })
      )
    ).andThen((value) => value);
  }

  const target = resolve(getFlag(parts, "--path") ?? DEFAULT_TARGET);
  return ResultAsync.fromPromise(
    (async () => {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, MAPLE_SKILL, { mode: 0o644 });
      return view(target);
    })(),
    (error) => toError("input", error)
  );
};

export const getSkillPath = (projectRoot: string): string =>
  join(projectRoot, DEFAULT_TARGET);
