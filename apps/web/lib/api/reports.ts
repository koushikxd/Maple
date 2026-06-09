"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useAction, useMutation, useQuery } from "convex/react";

/** Reports for a project. */
export const useReports = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.reports.list, projectId ? { projectId } : "skip");

/** A report + its findings. */
export const useReport = (reportId: Id<"reports"> | undefined) =>
  useQuery(api.reports.get, reportId ? { reportId } : "skip");

/** Lightweight status poll for a report (drives live progress). */
export const useReportStatus = (reportId: Id<"reports"> | undefined) =>
  useQuery(api.reports.status, reportId ? { reportId } : "skip");

/**
 * Primary report trigger. Action — `start`s the job internally, runs the full
 * worker pipeline, then resolves with the terminal result. Fire it without
 * blocking and drive live progress from `useReports` / `useReportStatus` /
 * `useJobTrace`; the resolved promise is just the done/failed signal.
 * Args: `{ projectId, runId, baselineIds }` → `{ jobId, reportId, reused }`.
 */
export const useGenerateReport = () => useAction(api.reports.generate);

/** Permanently delete a report and its report-owned rows. */
export const useDeleteReport = () => useMutation(api.reports.deleteReport);

/**
 * Low-level — DO NOT call standalone. `start` only inserts a queued job + a
 * `generating` report and runs nothing; with no scheduler in the backend the
 * report is orphaned (stuck "generating" forever). It exists as
 * `generate`'s internal building block. Use {@link useGenerateReport}.
 */
export const useStartReport = () => useMutation(api.reports.start);
