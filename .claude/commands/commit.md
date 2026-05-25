# Grouped Commit

Analyze all staged and unstaged changes, group them by monorepo scope, and create separate [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) for each group.

## Steps

1. **Scan changes**
   - Run `git status` (never use `-uall`)
   - Run `git diff --stat` for unstaged changes
   - Run `git diff --cached --stat` for staged changes
   - Run `git log --oneline -5` for recent commit style reference

2. **Group files by scope**

   Map each changed file to its scope based on **current Hellyeah monorepo structure**:

   | Directory | Scope |
   |---|---|
   | `apps/admin/` | `admin` |
   | `apps/api/` | `api` |
   | `apps/callback/` | `callback` |
   | `apps/xray/` | `xray` |
   | `packages/aima/` | `aima` |
   | `packages/cli/` | `cli` |
   | `packages/creative-engine/` | `creative` |
   | `packages/db/` | `db` |
   | `packages/managed-ads/` | `managed-ads` |
   | `packages/payments/` | `payments` |
   | `packages/shared/` | `shared` |
   | `packages/tsconfig/` | `tsconfig` |
   | `packages/xray-sdk/` | `xray-sdk` |
   | `docs/src/content/<area>/` | `docs(<area>)` (e.g. `docs(aima)`, `docs(payments)`) |
   | Root files (`.github/`, configs, `.claude/`) | `chore` (no scope) |

   Within a single package, split further when the change spans concerns:
   - Production source under `src/` → `feat`/`fix`/`refactor`/`perf` with the package scope
   - Test files under `__tests__/`, `*.test.ts`, `evals/` → `test(<package-scope>)`
   - Mark test changes that travel with their implementation (e.g. updated assertions for a new error message) as part of the implementation commit so each commit keeps the test suite green on its own. Standalone test scaffolding (new test files, eval cases, fixtures) belongs in its own `test(<scope>)` commit.

3. **Determine commit type per group** (per [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/))
   - `feat` — New feature, new files, new functionality
   - `fix` — Bug fix, correcting behavior
   - `chore` — Config, dependencies, tooling, formatting
   - `refactor` — Code restructuring without behavior change
   - `docs` — Documentation only
   - `style` — Formatting, whitespace (no logic change)
   - `perf` — Performance improvement
   - `test` — Adding or updating tests
   - `ci` — CI/CD configuration changes
   - Append `!` after type/scope for breaking changes: `feat(api)!: remove deprecated endpoint`

4. **Read key changed files** to understand intent
   - For each group, read the most significant changed files (not every file)
   - Understand what was added/modified/removed to write an accurate message

5. **Present the commit plan**

   Output a table like this:

  ```
  | # | Scope | Type | Files | Message |
  |---|-------|------|-------|---------|
  | 1 | aima  | feat | 5 files | feat(aima): own $50 minimum budget messaging (HEL-450) |
  | 2 | aima  | test | 6 files | test(aima): cover minimum-budget messaging via unit + eval cases |
  | 3 | aima  | docs | 2 files | docs(aima): align minimum budget wording with AIMA-owned rule |
  ```

   Then ask: "Execute these commits?" and wait for confirmation.

6. **Execute commits sequentially**

   For each group, run:
   ```bash
   git add <file1> <file2> ...
   git commit -m "$(cat <<'EOF'
   type(scope): message
   EOF
   )"
   ```

   - Add files by explicit path (never `git add .` or `git add -A`)
   - One commit per scope group
   - Run `git status` after all commits to verify clean state

## Rules

- **NEVER** run `git add .` or `git add -A` — always add specific files
- **NEVER** commit files that contain secrets (`.env`, credentials)
- **NEVER** push unless explicitly asked
- **NEVER** amend existing commits
- **DO NOT** run formatters or linters — commit files as-is
- If a group has only unrelated scattered changes, split further or ask
- Keep commit messages concise (1 line, under 72 chars)
- Focus on "why/what" not "how" in the message
- If `$ARGUMENTS` is provided, use it as context for the commit messages
