# Maple CLI

`apps/cli` is the Bun terminal client for Maple's Convex API boundary. It emits JSON for agents and prints a lightweight formatted text view for interactive terminals.

```bash
pnpm --filter cli dev -- projects list --json
pnpm --filter cli build
pnpm --filter cli dev -- skills install --json
```

Browser login depends on Better Auth bearer and one-time-token support being enabled on the existing API server. The CLI refuses to log raw tokens or secrets.

Bun is the runtime because it provides the single-binary build and test runner. Rendering is dependency-free string formatting: aligned tables, labelled detail output, semantic ANSI color when stdout is a terminal, and no styling when `NO_COLOR` is set or output is piped.

The canonical agent skill is source-controlled at `skills/maple-cli/SKILL.md`. The `skills install`
command copies the bundled skill into `.agents/skills/maple-cli/SKILL.md` for another project.
