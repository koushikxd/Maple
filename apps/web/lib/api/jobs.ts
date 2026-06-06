"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useQuery } from "convex/react";

/**
 * Live job trace: the job + its ordered agent steps. Drives the agent
 * step-trace UI in real time as a report job runs. Inert until `jobId` is known.
 */
export const useJobTrace = (jobId: Id<"jobs"> | undefined, limit?: number) =>
  useQuery(
    api.jobs.trace,
    jobId ? { jobId, ...(limit === undefined ? {} : { limit }) } : "skip"
  );
