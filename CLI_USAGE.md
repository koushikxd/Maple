# Maple CLI Usage

## Local Setup

```bash
pnpm install
pnpm --filter cli typecheck
pnpm --filter cli check
pnpm --filter cli test
pnpm --filter cli build
```

Run the CLI without building:

```bash
pnpm --filter cli dev -- help --json
```

Run the compiled binary:

```bash
./apps/cli/dist/maple help --json
```

## Agent Skill

The canonical Maple CLI skill lives at `skills/maple-cli/SKILL.md`.

After this repository is published, users can install it into another project with the skills CLI:

```bash
npx skills add <org-or-user>/cruize --skill maple-cli --agent '*' --copy -y
```

Users who already have the Maple CLI can install the bundled skill directly:

```bash
maple skills install
maple skills install --path ./custom/skills/maple-cli/SKILL.md --json
```

The default target is `.agents/skills/maple-cli/SKILL.md` in the current working directory.

## Configuration

The CLI stores credentials under `~/.config/maple/credentials.json` by default. Override this for
self-tests:

```bash
MAPLE_CONFIG_DIR="$(mktemp -d)" pnpm --filter cli dev -- help --json
```

Defaults:

- `MAPLE_WEB_URL=http://localhost:3000`
- `MAPLE_CONVEX_URL=http://127.0.0.1:3210`

## Login

Start the local stack:

```bash
pnpm dev
```

Then run:

```bash
pnpm --filter cli dev -- login
```

The web handoff page calls `/api/auth/one-time-token/generate`, then the CLI verifies the token with
`/api/auth/one-time-token/verify`. If the current backend does not expose those Better Auth routes,
the CLI reports the missing capability and does not store tokens.

## Self-Test Commands

After browser login works through the backend auth plugins, use:

```bash
maple projects list
maple projects list --json
maple upload ./crates/ingest/fixtures/captured/k6-baseline.jsonl --project <projectId> --json
maple upload ./crates/ingest/fixtures/captured/k6-regression.jsonl --project <projectId> --json
maple reports generate --project <projectId> --run <runId> --baselines <baselineId> --json
maple reports get <reportId> --json
maple findings list --project <projectId> --status open | cat
```

Expected behavior:

- TTY output prints aligned tables for lists and labelled detail views for single records.
- Piped output and `--json` produce parseable JSON.
- `NO_COLOR=1 maple projects list` strips ANSI color from the human view.
- Upload uses `generateUploadUrl`, posts the file, then calls `ingest.upload`.
- Parse failures return an artifact id and `runId: null`.
