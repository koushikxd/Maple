import { artifacts, extracts } from "./artifacts.table";
import { connections, secrets } from "./connections.table";
import { jobs, steps } from "./jobs.table";
import { projects } from "./projects.table";
import { findings, reports } from "./reports.table";
import { metrics, runs, series } from "./runs.table";

export const tables = {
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
