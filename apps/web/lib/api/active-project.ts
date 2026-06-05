"use client";

import type { Id } from "@workspace/api/model";

import { useActiveProject } from "@/components/providers/active-project";

/**
 * Single source of truth for the active `projectId`, read from the cookie-backed
 * `ActiveProjectProvider` (not the URL). Domain hooks call this to scope their
 * Convex queries; switching projects in the sidebar re-renders consumers and
 * refetches their data. Always defined inside the app shell — the server layout
 * guarantees a project is active before the provider mounts.
 */
export const useActiveProjectId = (): Id<"projects"> =>
  useActiveProject().activeProjectId;
