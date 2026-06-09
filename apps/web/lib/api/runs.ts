"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";

/** Recent runs for a project. */
export const useRecentRuns = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.runs.listRecent, projectId ? { projectId } : "skip");

/** A run + its metric summaries. */
export const useRun = (runId: Id<"runs"> | undefined) =>
  useQuery(api.runs.get, runId ? { runId } : "skip");

/**
 * Paginated time-series points for a metric.
 * Args: `{ metricId, kind, startIndex?, limit? }`. Inert until args are ready.
 */
export const useRunSeries = (
  args: FunctionArgs<typeof api.runs.listSeries> | undefined
) => useQuery(api.runs.listSeries, args ?? "skip");

/** Permanently delete a run and its run-owned analysis rows. */
export const useDeleteRun = () => useMutation(api.runs.deleteRun);
