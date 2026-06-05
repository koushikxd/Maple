import { api } from "@workspace/api/api";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { PropsWithChildren } from "react";

import { Shell } from "@/components/layout/shell";
import { Onboarding } from "@/components/onboarding/onboarding";
import { ActiveProjectProvider } from "@/components/providers/active-project";
import { ACTIVE_PROJECT_COOKIE } from "@/lib/active-project";
import { fetchAuthQuery, isAuthenticated } from "@/lib/auth-server";

/**
 * Auth + project gate for every app route. Runs server-side:
 *   1. Unauthenticated → `/auth`.
 *   2. No projects yet → onboarding (create your first/default project).
 *   3. Otherwise resolve the active project from the cookie (falling back to the
 *      most-recent project) and seed the client `ActiveProjectProvider`, so the
 *      shell and all project-scoped hooks are in scope before first paint.
 */
const AppLayout = async ({ children }: PropsWithChildren) => {
  if (!(await isAuthenticated())) {
    redirect("/auth");
  }

  const projects = await fetchAuthQuery(api.projects.list);
  const fallback = projects[0];
  if (!fallback) {
    return <Onboarding />;
  }

  const cookieStore = await cookies();
  const cookieId = cookieStore.get(ACTIVE_PROJECT_COOKIE)?.value;
  const active =
    projects.find((project) => project._id === cookieId) ?? fallback;

  return (
    <ActiveProjectProvider
      initialProjectId={active._id}
      initialProjectName={active.name}
    >
      <Shell>{children}</Shell>
    </ActiveProjectProvider>
  );
};

export default AppLayout;
