import type { CommandResult } from "./types";

const GROUPS = {
  artifacts: [
    "maple artifacts list --project <projectId>",
    "maple artifacts get <artifactId>",
  ],
  connections: [
    "maple connections list --project <projectId>",
    "maple connections get <connectionId>",
    'maple connections create --project <projectId> --kind prometheus --name prod --config-json \'{"kind":"prometheus","endpoint":"https://prom.example.com"}\'',
    'maple connections update <connectionId> --kind prometheus --name prod --config-json \'{"kind":"prometheus","endpoint":"https://prom.example.com"}\'',
    "maple connections disable <connectionId>",
  ],
  findings: [
    "maple findings open --project <projectId>",
    "maple findings list --project <projectId> --status open --limit 20",
    "maple findings get <findingId>",
    "maple findings status <findingId> --project <projectId> --status resolved",
  ],
  jobs: ["maple jobs trace <jobId> --limit 20"],
  login: ["maple login"],
  projects: [
    "maple projects list",
    "maple projects get <projectId>",
    "maple projects overview <projectId>",
    'maple projects create --name "Checkout API" --slug checkout-api',
    "maple projects archive <projectId>",
  ],
  reports: [
    "maple reports list --project <projectId>",
    "maple reports generate --project <projectId> --run <runId> --baselines <baselineId>",
    "maple reports get <reportId>",
    "maple reports status <reportId>",
  ],
  runs: [
    "maple runs list --project <projectId>",
    "maple runs get <runId>",
    "maple runs series --metric <metricId> --kind latency --limit 10",
  ],
  search: [
    "maple search reports --project <projectId>",
    "maple search report <reportId> --project <projectId>",
    "maple search findings --project <projectId> --status open",
    "maple search metrics --project <projectId> --run <runId> --kind latency",
    "maple search extracts --project <projectId> --text checkout",
    "maple search artifact <artifactId> --project <projectId> --limit 20",
    "maple search steps <jobId> --project <projectId>",
    "maple search prometheus --project <projectId> --query 'rate(http_requests_total[5m])'",
  ],
  secrets: [
    "maple secrets get <connectionId>",
    'maple secrets set <connectionId> --credential-json \'{"method":"bearer","token":"..."}\'',
  ],
  skills: ["maple skills install", "maple skills install --path <target>"],
  upload: ["maple upload <k6-result.json> --project <projectId>"],
} as const satisfies Record<string, readonly string[]>;

type Group = keyof typeof GROUPS;

const isGroup = (value: string): value is Group => value in GROUPS;

export const getHelp = (): CommandResult => ({
  title: "Maple CLI",
  data: {
    commands: Object.keys(GROUPS),
    json: "Use --json or pipe output for machine-readable JSON.",
  },
});

export const getGroupHelp = (group: string): CommandResult =>
  isGroup(group)
    ? {
        title: `maple ${group}`,
        data: {
          commands: [...GROUPS[group]],
          json: "Add --json for machine-readable output.",
        },
      }
    : getHelp();
