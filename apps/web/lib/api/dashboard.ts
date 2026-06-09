"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useConvexAuth, useQuery } from "convex/react";

export type DashboardRange = "7d" | "30d" | "all";

export const useDashboard = (
  projectId: Id<"projects"> | undefined,
  range: DashboardRange
) => {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(
    api.dashboard.summary,
    isAuthenticated && projectId ? { projectId, range } : "skip"
  );
};
