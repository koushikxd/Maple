"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { env } from "@/lib/env";

const convex = new ConvexReactClient(env.NEXT_PUBLIC_CONVEX_URL);

export const ConvexClientProvider = ({ children }: React.PropsWithChildren) => (
  <ConvexProvider client={convex}>{children}</ConvexProvider>
);
