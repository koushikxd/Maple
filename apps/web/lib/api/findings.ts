"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";

/** Open findings for a project. */
export const useOpenFindings = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.findings.listOpen, projectId ? { projectId } : "skip");

/**
 * Findings filtered by status.
 * Args: `{ projectId, status, limit? }` (status ∈ open|acknowledged|resolved).
 */
export const useFindings = (
  args: FunctionArgs<typeof api.findings.list> | undefined
) => useQuery(api.findings.list, args ?? "skip");

/** A single finding. */
export const useFinding = (findingId: Id<"findings"> | undefined) =>
  useQuery(api.findings.get, findingId ? { findingId } : "skip");

/** Transition a finding's status. */
export const useUpdateFindingStatus = () =>
  useMutation(api.findings.updateStatus);
