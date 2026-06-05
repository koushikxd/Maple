"use client";

import type { Id } from "@workspace/api/model";
import { useParams } from "next/navigation";

/**
 * Single source of truth for the active `projectId`, read from the route param
 * (`/dashboard/[projectId]/...`). The URL is the project selector — no global
 * store or context. Returns `undefined` when not inside a project-scoped route,
 * which lets domain hooks stay inert (`"skip"`) until a project is in scope.
 */
export const useActiveProjectId = (): Id<"projects"> | undefined => {
  const params = useParams<{ projectId?: string }>();
  // The route segment is an arbitrary string; this cast does not validate it.
  // The backend is the validation boundary — `requireProject` rejects any
  // unknown/unowned id, so a malformed URL fails server-side, not here.
  return (params?.projectId as Id<"projects"> | undefined) ?? undefined;
};
