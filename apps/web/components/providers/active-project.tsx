"use client";

import type { Id } from "@workspace/api/model";
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { writeActiveProjectCookie } from "@/lib/active-project";

type ActiveProjectContextValue = {
  activeProjectId: Id<"projects">;
  setActiveProjectId: (projectId: Id<"projects">) => void;
  /**
   * The active project's name as resolved server-side at load. Consumers use it
   * as the fallback label until the client `useProjects` query hydrates, so the
   * switcher and breadcrumbs never flash a placeholder on refresh.
   */
  activeProjectName: string;
};

const ActiveProjectContext = createContext<ActiveProjectContextValue | null>(
  null
);

type ActiveProjectProviderProps = PropsWithChildren<{
  /** Resolved server-side from the cookie (or the first project as fallback). */
  initialProjectId: Id<"projects">;
  /** Name of the initially-active project, for a flash-free first paint. */
  initialProjectName: string;
}>;

/**
 * Holds the active project for the client tree. Seeded by the server layout so
 * the first paint is already scoped to the right project; switching updates the
 * cookie (for the next server render) and re-renders consumers, which makes
 * every Convex query bound to `activeProjectId` refetch — no navigation needed.
 */
export const ActiveProjectProvider = ({
  initialProjectId,
  initialProjectName,
  children,
}: ActiveProjectProviderProps) => {
  const [activeProjectId, setActive] =
    useState<Id<"projects">>(initialProjectId);

  const setActiveProjectId = useCallback((projectId: Id<"projects">) => {
    writeActiveProjectCookie(projectId);
    setActive(projectId);
  }, []);

  const value = useMemo(
    () => ({
      activeProjectId,
      setActiveProjectId,
      activeProjectName: initialProjectName,
    }),
    [activeProjectId, setActiveProjectId, initialProjectName]
  );

  return (
    <ActiveProjectContext.Provider value={value}>
      {children}
    </ActiveProjectContext.Provider>
  );
};

export const useActiveProject = (): ActiveProjectContextValue => {
  const ctx = useContext(ActiveProjectContext);
  if (!ctx) {
    throw new Error(
      "useActiveProject must be used within an ActiveProjectProvider"
    );
  }
  return ctx;
};
