import { artifacts, extracts } from "./artifacts.table";
import { connections, secrets } from "./connections.table";
import { jobs, steps } from "./jobs.table";
import { findings, reports } from "./reports.table";
import { metrics, runs, series } from "./runs.table";
import { projects, users } from "./users.table";

export const tables = {
  users,
  projects,
  connections,
  secrets,
  artifacts,
  extracts,
  runs,
  metrics,
  series,
  jobs,
  reports,
  findings,
  steps,
} as const;
