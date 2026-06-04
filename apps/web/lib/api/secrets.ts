"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useAction, useQuery } from "convex/react";

/** Secret fingerprint for a connection (never the raw credential). */
export const useSecret = (connectionId: Id<"connections"> | undefined) =>
  useQuery(api.secrets.get, connectionId ? { connectionId } : "skip");

/**
 * Encrypt + store a credential for a connection. Action (encrypts server-side).
 * `credential` is a union keyed by `method`:
 * `bearer { token }`, `basic { username, password }`, `header { headerName, headerValue }`.
 */
export const useSetSecret = () => useAction(api.secrets.set);
