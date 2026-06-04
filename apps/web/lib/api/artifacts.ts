"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useQuery } from "convex/react";

/** Artifacts (uploaded files) for a project. */
export const useArtifacts = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.artifacts.list, projectId ? { projectId } : "skip");

/** A single artifact + a short-lived download URL (`url` may be null). */
export const useArtifact = (artifactId: Id<"artifacts"> | undefined) =>
  useQuery(api.artifacts.get, artifactId ? { artifactId } : "skip");
