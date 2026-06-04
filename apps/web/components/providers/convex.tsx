"use client";

import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { ConvexReactClient } from "convex/react";
import { authClient } from "@/lib/auth-client";
import { env } from "@/lib/env";

const convex = new ConvexReactClient(env.NEXT_PUBLIC_CONVEX_URL);

type ConvexClientProviderProps = React.PropsWithChildren<{
  initialToken?: string | null;
}>;

export const ConvexClientProvider = ({
  children,
  initialToken,
}: ConvexClientProviderProps) => (
  <ConvexBetterAuthProvider
    authClient={authClient}
    client={convex}
    initialToken={initialToken}
  >
    {children}
  </ConvexBetterAuthProvider>
);
