"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useConvexAuth, useMutation, useQuery } from "convex/react";

/** All projects owned by the authenticated user. Reactive. */
export const useProjects = () => {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(api.projects.list, isAuthenticated ? {} : "skip");
};

/** A single project. Inert until `projectId` is known and auth is ready. */
export const useProject = (projectId: Id<"projects"> | undefined) => {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(
    api.projects.get,
    isAuthenticated && projectId ? { projectId } : "skip"
  );
};

/** Project + its recent runs, reports, findings, connections in one read. */
export const useProjectOverview = (projectId: Id<"projects"> | undefined) => {
  const { isAuthenticated } = useConvexAuth();
  return useQuery(
    api.projects.overview,
    isAuthenticated && projectId ? { projectId } : "skip"
  );
};

/** Create a project → returns `Id<"projects">`. */
export const useCreateProject = () => useMutation(api.projects.create);

/** Archive a project. */
export const useArchiveProject = () => useMutation(api.projects.archive);
