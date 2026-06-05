import { redirect } from "next/navigation";
import type { PropsWithChildren } from "react";

import { isAuthenticated } from "@/lib/auth-server";

/**
 * Auth gate for every app route. Server-side check using the better-auth helper
 * — no edge-cookie parsing. `/auth` and `/api/auth/[...all]` live outside this
 * group and stay public. By the time any project-scoped hook mounts below this
 * layout, the user is guaranteed authenticated.
 */
const AppLayout = async ({ children }: PropsWithChildren) => {
  if (!(await isAuthenticated())) {
    redirect("/auth");
  }

  return <>{children}</>;
};

export default AppLayout;
