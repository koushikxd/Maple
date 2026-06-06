"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useMutation, useQuery } from "convex/react";

/** Connections for a project. Inert until `projectId` is known. */
export const useConnections = (projectId: Id<"projects"> | undefined) =>
  useQuery(api.connections.list, projectId ? { projectId } : "skip");

/** A single connection. */
export const useConnection = (connectionId: Id<"connections"> | undefined) =>
  useQuery(api.connections.get, connectionId ? { connectionId } : "skip");

/**
 * Create a connection. `config` is a discriminated union keyed by `kind`:
 * `upload → { kind }`, `prometheus | otlp → { kind, endpoint }`.
 */
export const useCreateConnection = () => useMutation(api.connections.create);

/** Update a connection's kind/name/config. */
export const useUpdateConnection = () => useMutation(api.connections.update);

/** Disable a connection. */
export const useDisableConnection = () => useMutation(api.connections.disable);
