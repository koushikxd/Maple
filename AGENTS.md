# Cruize Agent Instructions

Cruize is a hackathon project for AI-driven performance analysis and regression detection. Build PS-1 first: ingest existing performance data, detect regressions against baselines, correlate likely causes, and explain findings with cited evidence. PS-2 load-test script generation is later scope.

## Source of Truth

Read these before architecture or feature work:

- `apps/docs/content/context.mdx`: problem framing, constraints, and non-negotiables.
- `apps/docs/content/architecture.mdx`: system design, module seams, agent behavior, Rust worker, report flow, and demo path.
- `apps/docs/content/database.mdx`: Convex schema, indexes, table names, type rules, and authorization rules.
- `apps/docs/content/roster.mdx`: ownership boundaries and parallel work plan.
- `apps/docs/content/strategy.mdx`: judging and demo positioning. Use for presentation/demo choices, not core architecture.
- `apps/docs/content/prompting.mdx`: rules for tool descriptions, agent instructions, and narration prompts. Read before touching any LLM-facing string.

If docs and code disagree, verify the current code and call out the drift. Do not silently choose one.

## Mandatory Code Rules

These rules are load-bearing. Follow them before local preference, generated defaults, framework examples, or generic lint suggestions. If a task appears to require breaking one, call it out before editing.

### Quality Gates

- After every edit or feature implementation, run a typecheck and lint/format check from the repository root or the relevant codebase root.
- Required root commands are `pnpm typecheck` and `pnpm check`.
- If lint or format errors appear, fix them efficiently and coherently. Do not stack patchwork fixes just to silence the checker.
- A task is not complete until both gates pass, unless the remaining failures are clearly unrelated pre-existing issues. If failures are unrelated, report the exact failing files and diagnostics summary.

### Code Style

- Use TypeScript with strict, explicit domain boundaries.
- Use arrow functions everywhere. Do not add function declarations.
- Use named exports. Default exports are allowed only for framework entry points and route modules that require them.
- Use kebab-case file names.
- Prefer single-word nouns for names everywhere, including files, folders, tables, modules, components, types, and variables. Use multi-word names only when one word would be unclear or a tool/framework convention requires it.
- Use `@/` for cross-directory imports inside apps that define the alias. Use relative imports for same-directory files.
- Do not use relative imports across directories.
- Let TypeScript infer obvious local types. Annotate boundaries, exported functions, public contracts, and places where inference harms clarity.
- Use `const` objects plus `as const` instead of enums.
- Use `satisfies` plus `as const` for config maps.
- Use `camelCase` for variables/functions, `PascalCase` for types/components, and `SCREAMING_SNAKE_CASE` for constants.
- Use verb semantics consistently: `get` must exist, `find` may not exist, then `create`, `update`, `delete`.
- Prefer short obvious names in local scope: `db`, `ctx`, `cfg`. Do not inflate names like `databaseClient` without a reason.
- No `any`. Use `unknown` and narrow.
- No inline object types in generic parameters or exported signatures. Name the type.
- No comments that restate code, section divider comments, or JSDoc on internal functions.
- No barrel files in app code. The only allowed app-code exception is `src/utils/index.ts`.
- Do not use `I` prefixes on interfaces or types.

### Rust Documentation

- Rust documentation must be terse and contract-focused. Do not add verbose module prose, examples, or narrative explanation unless the code is not self-descriptive.
- Add rustdoc only where it clarifies public API contracts, units, invariants, ownership, failure modes, or scaffold status.
- Public Rust functions returning `Result` must include a concise `# Errors` section.
- Do not document private Rust items unless the implementation has a non-obvious invariant.

### Runtime and Error Handling

- Adapter and domain failures should return typed results, not throw for expected failures.
- Use `neverthrow` Result types where the package already uses or introduces Result-based flows. Do not add ad-hoc `{ ok: boolean }` variants next to an established Result contract.
- Throw only for programmer errors or impossible states, and throw `Error` objects.
- Do not log PII: no IPs, user agents, cookies, auth headers, raw request headers, or secret-bearing payloads.

### Schema and Validation

- Runtime schemas are the source of truth at boundaries. Derive TypeScript types from Convex validators or Zod schemas where possible.
- For Rust worker contracts, define or validate the TypeScript boundary schema and keep Rust serde types aligned.
- Do not hand-write separate DB validation schemas when a schema-derived option exists.
- Do not hardcode duplicate domain types when they can be derived from Convex schema, Zod, or package contracts.
- This project is Convex-first. Do not add Drizzle rules, migrations, manual column strings, or drizzle-zod unless the storage decision changes.
- If SQL is introduced later, map naming at the SQL seam instead of contaminating Convex field names.

### Prompting and LLM-Facing Text

- Any change to an LLM-facing string follows `apps/docs/content/prompting.mdx`. LLM-facing means tool descriptions and `.describe()` inputs, agent instructions, and narration or Q&A system/user prompts. This currently means `packages/api/convex/report/narrate.ts`, `apps/web/lib/agent/qa.ts`, and `apps/web/lib/agent/tools.ts`.
- Every tool description carries the six ingredients: active-verb intent, a call trigger, per-field input docs, the real wrapped return shape, a boundary clause, and a downstream chain hint. A wrong return shape or a missing boundary clause is a defect, not a style gap.
- Keep tool ids resource-noun form and object keys `camelCase`. The id is a model-facing label; the key is a code contract. Do not conflate them.
- Keep the `qa.ts` capabilities, workflow, examples, and tool chain hints in sync. A renamed tool or rewired read-chain updates all of them together.
- Keep the narration static prefix first and byte-stable for OpenAI prefix caching. Dynamic data goes in the user turn. Bump the `promptCacheKey` suffix when the static prefix changes materially.
- Never transform an Evidence Pack `quote` on its way into the prompt. The Quote-Rule validator matches raw `ref.quote`; serialization may change, the quote may not.
- The no-em-dash / no-semicolon style rule applies only to model-written output fields (narration `summary`/`recommendation`/`challenge`, Q&A answers) via the `<style>` block. In model-read text it is a mechanical punctuation swap only. Never delete a boundary clause or chain arrow for style. Selection accuracy outranks aesthetics.

### UI Rules

- `apps/web` uses Next.js, React, shadcn/ui (UI + Charts).
- Use semantic HTML and accessible shadcn/ui composition.
- Use the Next.js image component for product images when images are needed.
- The dashboard should expose evidence: raw artifacts, metric citations, report trace steps, and highlightable source fragments.
- The assistant is stateless in PS-1. Do not persist threads or messages.

## Product Boundaries

- Ship one working PS-1 vertical slice over broad partial coverage.
- Do not build PS-2 load generation unless explicitly asked.
- QualiBrix is unavailable. Do not target it.
- The verdict is deterministic. LLMs may orchestrate, challenge, narrate, and recommend; they must not compute metrics, percentiles, regressions, Prometheus values, or canonical parsed output.
- Claim correlation/localization, not proven causation.
- No auto-remediation, auto-merge, infra changes, GitHub integration, scheduler UI, Slack/email delivery, or persisted assistant chat in the first slice unless explicitly requested.
- The demo path is Spring PetClinic with a real togglable N+1 query and honest ingested data.

## Architecture Rules

- Keep verdict logic in `crates/analysis`. It has no Convex, Mastra, Better Auth, or network dependency.
- Keep source adapters in `crates/ingest`. Adapters parse and validate source data, return typed results, and do not write Convex documents.
- Keep the HTTP boundary over Rust in `crates/worker`. It exposes coarse endpoints such as `/ingest` and `/analyze`; it owns no auth, Convex IDs, persistence, reports, or agent behavior.
- Keep Convex persistence, authorization, file storage, report jobs, search tools, worker response validation, and HTTP routes in `packages/api`.
- Keep `packages/engine` as a Turbo task adapter for Cargo commands, not as product logic.
- `apps/web` talks to Convex only. It may import generated Convex references and types, but not Convex implementation modules.
- There is no CLI package. Do not reintroduce `packages/cli` or terminal command surfaces unless explicitly requested.
- The skill, if present, should be a thin descriptor around the API/report contract. It contains no parsing, analysis, or report logic.
- Avoid registries, platform layers, or generic adapter abstractions until the second real implementation proves the shape.

## Data and Convex Rules

- Product nouns are `projects`, `runs`, `reports`, `findings`, `connections`, and `assistant`.
- Use plural one-word table names where possible.
- Convex fields are `camelCase`; do not force `snake_case` fields in Convex.
- Index names use `by_` plus fields in query order, for example `by_projectId_status`.
- Add indexes only for known access paths. Avoid redundant prefix indexes unless both are needed.
- Use `_creationTime` for database creation time. Add timestamps only when they carry domain meaning.
- Public Convex functions validate args and returns, resolve the Better Auth session, check project ownership, and return UI-safe data only.
- Public reactive queries start from the current user or a verified `projectId`, then use `withIndex`. No public full-table scans.
- Keep reads bounded. Use `take`, pagination, summaries, or child tables instead of unbounded `collect()`.
- Verify referenced documents exist, belong to the same `projectId`, and are owned by the current user before writing child references.
- Raw artifacts stay in Convex file storage; store structure in tables and indexes, not fake storage paths.
- No public query returns secrets. Callable credentials are encrypted, not hashed.
- Do not store the whole `NormalizedRun` as one large document. Persist runs, metrics, bounded series chunks, artifacts, and extracts.

## Package Management and Commands

- Package manager: `pnpm@11.4.0`. Do not use npm or yarn.
- Do not manually edit `package.json` to add dependencies. Use the package manager command that updates the lockfile.
- Install dependencies: `pnpm install`.
- Dev server: `pnpm dev`.
- Build: `pnpm build`.
- Typecheck: `pnpm typecheck`.
- Lint/format check: `pnpm check`.
- Auto-fix formatting/lint: `pnpm fix`.
- Root scripts use Turbo. Prefer filtered runs when the change is scoped.
- Rust enters Turbo through `packages/engine`; run direct Cargo commands from `crates/` or via that package when the task touches Rust.

## Testing and Verification

- Use Cargo for deterministic statistics, parser, worker, and correlation tests.
- Rust changes must satisfy `cargo fmt --all --check`, `cargo clippy --manifest-path crates/Cargo.toml --all-targets --all-features --locked -- -D warnings`, `cargo check --manifest-path crates/Cargo.toml`, and `cargo test --manifest-path crates/Cargo.toml`.
- The regression gate needs Rust tests for known baseline, real regression, noisy-but-fine, and good-vs-good inputs.
- Parser adapters need Rust fixtures for good and bad artifacts.
- TypeScript fixture tests should validate that worker JSON still matches Convex-facing schemas when those schemas change.
- After every edit or feature implementation, run `pnpm typecheck` and `pnpm check` from the root or relevant codebase root.
- Fix lint and format failures coherently instead of piling on narrow patches.
- Do not treat lint as proof of correctness. Verify the business behavior the change claims.

## Security

- Better Auth owns identity and sessions. Product tables reference the local app user, not email.
- Resolve the local app user before reading or writing product data.
- No raw secrets, credentials, headers, cookies, user agents, or IP addresses in logs, reports, assistant context, fixtures, or docs.
- Public reads return redacted connection config only.
- Use project-rooted object keys if raw artifacts ever move to S3/R2.

## Ownership

- `crates/analysis`, `crates/ingest`, `crates/worker`, first Convex schema/API seams, and base package wiring are Bharath-owned.
- `apps/web`, Better Auth screens, dashboard, upload flow, report/finding surfaces, assistant UI, and shadcn/Recharts composition are Koushik-owned.
- Fixtures, presentational support components, QA notes, docs, and small typed API consumers are Nandu-owned.
- Generated Convex files are API-owner territory. Do not create formatting churn there unless the task owns generation.
- Any task touching secrets, schema, or report verdicts needs Bharath review before merge. Any user-facing flow change needs Koushik review before merge.

## Agent Workflow

- Keep changes surgical. Every changed line must trace to the request.
- For non-trivial work, state success criteria and verification before editing.
- Use existing docs and package seams before inventing new structure.
- If a requested rule conflicts with `apps/docs/content/*`, say so and ask or make the narrowest documented-compatible choice.
- When behavior depends on current package APIs, verify locally instead of relying on memory.
