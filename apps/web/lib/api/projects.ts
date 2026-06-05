"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useMutation, useQuery } from "convex/react";

/** All projects owned by the authenticated user. Reactive. */
export const useProjects = () => useQuery(api.projects.list);

/** A single project. Inert until `projectId` is known. */
export const useProject = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.projects.get, projectId ? { projectId } : "skip");

/** Project + its recent runs, reports, findings, connections in one read. */
export const useProjectOverview = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.projects.overview, projectId ? { projectId } : "skip");

/** Create a project → returns `Id<"projects">`. */
export const useCreateProject = () => useMutation(api.projects.create);

/** Archive a project. */
export const useArchiveProject = () => useMutation(api.projects.archive);
