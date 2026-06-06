# Design Guide

How Cruize looks and why. This app is reports, charts, and metrics — dense data that
people scan. The whole job of the design is to make status readable at a glance without
the screen turning into noise. Read this before touching UI.

Inspiration: Linear and similar analytics/CRM dashboards — calm neutral surfaces,
**color used only where it carries meaning** (status, verdict, severity, pipeline state),
soft tinted pills instead of loud solid fills.

## Core principle

**Neutral by default, color for meaning.** Most of the UI is grayscale (text, borders,
cards, surfaces). Color appears only on things a user needs to triage:

- Is this run/report passing or failing?
- How severe is this finding?
- Is this thing still running?

If a color doesn't answer one of those, it shouldn't be there. Don't color decoration,
section headers, nav, or generic counts.

## Theme

Both light and dark are first-class. Colors live as OKLCH CSS variables in
`apps/web/app/globals.css` — `:root` (light) and `.dark`. Never hardcode hex/rgb in
components; always reference tokens via Tailwind utilities (`bg-success/10`, `text-info`).

Surfaces stay near-monochrome so the semantic colors pop:

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | near-white | near-black | page |
| `card` | white | dark gray | panels, table rows |
| `muted-foreground` | mid gray | mid gray | secondary text, labels |
| `border` | light gray | white @ 8% | dividers, outlines |

## Semantic colors

Four meanings, one hue each. Defined as token + foreground for light and dark.

| Meaning | Hue | Token | Used for |
|---|---|---|---|
| Good / done / pass | green | `success` | ready, passed, resolved, done, succeeded |
| Bad / fail | red | `destructive` | failed, critical |
| In progress | blue | `info` | processing, generating, running, started, acknowledged, medium severity |
| Caution | amber | `warning` | inconclusive, open findings, high severity |
| Neutral | none | `outline` / `ghost` | low severity, queued, anything without a state |

These are the *only* status colors. Don't invent new ones per feature.

## Soft-tint style (not solid fills)

Status is shown with a tinted pill, not a saturated block. The pattern (see the
`destructive`/`success`/`warning`/`info` variants in `components/ui/badge.tsx`):

```
bg-{color}/10  text-{color}  dark:bg-{color}/20
```

Tinted background + saturated text. Reads clearly in both themes, stays calm in a dense
table. Avoid solid `bg-{color} text-white` for status — too heavy at row scale.

## One source of truth for status → color

Every status/verdict/severity enum maps to a badge variant in
`apps/web/components/shared/tone.ts`. **Change color there, not in pages.** Every
consumer (dashboard, `/runs`, `/reports`, `/findings`, detail views) reads from these
maps, so one edit propagates everywhere.

When you add a new status enum: add its `*Tone` record in `tone.ts` using the meanings
above. Don't sprinkle `className="text-green-500"` in a component.

## Charts

Metrics and trends are the point of this app, so charts get a real palette — not all one
hue. Five distinct, evenly-readable hues in `--chart-1..5` (blue → green → amber → violet
→ red), same values tuned per theme.

- Single-series line (e.g. latency trend): uses `--chart-1` (blue).
- Multi-series / stacked / categorical: assign `--chart-1..5` in order.
- Keep chart hues consistent with semantic meaning where it applies (a "failed" segment
  should be red, not whatever index it lands on).
- Axes, grid, and labels stay neutral (`muted-foreground`, faint grid) so the data lines
  carry the color.

## Quick rules for agents

- Status indicator? → use `tone.ts` + a `Badge` variant. Never hand-roll colors.
- Need a new semantic state? → reuse one of the four meanings; don't add a hue.
- Coloring something that isn't a state? → stop, it should be neutral.
- New color value? → add a token in `globals.css` for **both** light and dark, register
  it in `@theme inline`, then use the Tailwind utility. No inline hex.
- Always check both themes before shipping — tints that read in dark can wash out in
  light and vice versa.
