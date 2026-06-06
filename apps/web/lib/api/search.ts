"use client";

import { api } from "@workspace/api/api";
import { useAction, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";

/**
 * Evidence-wrapped read views for the assistant / citation surfaces. Each
 * returns an `evidence` field alongside the data. The dashboard and standard
 * surfaces should prefer the plain `runs` / `reports` / `findings` hooks;
 * reserve these `search.*` views for agent/evidence UI to avoid dual wiring.
 *
 * Every hook takes the function's args object and stays inert (`"skip"`) until
 * it's provided.
 */

export const useSearchRuns = (
  args: FunctionArgs<typeof api.search.listRuns> | undefined
) => useQuery(api.search.listRuns, args ?? "skip");

export const useSearchRun = (
  args: FunctionArgs<typeof api.search.getRun> | undefined
) => useQuery(api.search.getRun, args ?? "skip");

export const useSearchMetrics = (
  args: FunctionArgs<typeof api.search.searchMetrics> | undefined
) => useQuery(api.search.searchMetrics, args ?? "skip");

export const useSearchSeries = (
  args: FunctionArgs<typeof api.search.readSeries> | undefined
) => useQuery(api.search.readSeries, args ?? "skip");

export const useSearchReports = (
  args: FunctionArgs<typeof api.search.listReports> | undefined
) => useQuery(api.search.listReports, args ?? "skip");

export const useSearchReport = (
  args: FunctionArgs<typeof api.search.getReport> | undefined
) => useQuery(api.search.getReport, args ?? "skip");

export const useSearchFindings = (
  args: FunctionArgs<typeof api.search.listFindings> | undefined
) => useQuery(api.search.listFindings, args ?? "skip");

export const useSearchExtracts = (
  args: FunctionArgs<typeof api.search.searchExtracts> | undefined
) => useQuery(api.search.searchExtracts, args ?? "skip");

export const useReadArtifact = (
  args: FunctionArgs<typeof api.search.readArtifact> | undefined
) => useQuery(api.search.readArtifact, args ?? "skip");

export const useReadSteps = (
  args: FunctionArgs<typeof api.search.readSteps> | undefined
) => useQuery(api.search.readSteps, args ?? "skip");

/**
 * Proxy a PromQL query through a project's Prometheus connection. Action
 * (external HTTP). Args: `{ projectId, connectionId?, query, start?, end? }`.
 */
export const useQueryPrometheus = () => useAction(api.search.queryPrometheus);
