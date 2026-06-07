"use client";

import { api } from "@workspace/api/api";
import type { Id } from "@workspace/api/model";
import { useAction, useMutation } from "convex/react";
import { useCallback } from "react";

export type UploadErrorCode = "not-authenticated" | "validation" | "network";

export type UploadError = {
  code: UploadErrorCode;
  message: string;
};

export type UploadResult = {
  artifactId: string;
  runId: string | null;
  /**
   * Present when the worker rejected the file. Carries only the worker's safe,
   * fixed `message` (e.g. "artifact could not be parsed") — never the untrusted
   * `detail`, which the worker client strips because it can contain secrets.
   */
  parseError?: { message: string };
};

export type UploadOutcome =
  | { ok: true; value: UploadResult }
  | { ok: false; error: UploadError };

const NOT_AUTHENTICATED_PATTERN = /not authenticated|unauthenticat|unauthor/i;

const toUploadError = (error: unknown): UploadError => {
  const message = error instanceof Error ? error.message : String(error);
  if (NOT_AUTHENTICATED_PATTERN.test(message)) {
    return { code: "not-authenticated", message: "Please sign in again." };
  }
  return { code: "network", message: message || "Upload failed." };
};

/**
 * Three-step manual upload, orchestrating the real `ingest.*` backend:
 *  1. `ingest.generateUploadUrl` (mutation) → one-time upload URL.
 *  2. `POST` the file to that URL → `{ storageId }` from Convex storage.
 *  3. `ingest.upload` (action) → parses + persists runs/metrics/series/extracts.
 *
 * `connectionId` is intentionally omitted: manual uploads need no connection
 * (k6 result files only, size cap enforced server-side). Returns the existing
 * `UploadOutcome` discriminated union so `components/upload/card.tsx` is unchanged
 * in shape. Wrapped as a plain `async (file, projectId) => UploadOutcome` callable.
 */
export const useUploadArtifact = () => {
  const generateUploadUrl = useMutation(api.ingest.generateUploadUrl);
  const ingest = useAction(api.ingest.upload);

  return useCallback(
    async (
      file: File,
      projectId: Id<"projects">,
      /** Fired once the file is in storage and server-side ingest begins. */
      onIngesting?: () => void
    ): Promise<UploadOutcome> => {
      try {
        const url = await generateUploadUrl();
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": file.type || "application/octet-stream",
          },
          body: file,
        });

        if (!response.ok) {
          return {
            ok: false,
            error: {
              code: "network",
              message: `Storage upload failed (${response.status}).`,
            },
          };
        }

        const { storageId } = (await response.json()) as {
          storageId: Id<"_storage">;
        };

        onIngesting?.();
        const result = await ingest({ projectId, storageId, name: file.name });

        return {
          ok: true,
          value: {
            artifactId: result.artifactId,
            runId: result.runId,
            ...(result.error === undefined
              ? {}
              : { parseError: { message: result.error.message } }),
          },
        };
      } catch (error) {
        return { ok: false, error: toUploadError(error) };
      }
    },
    [generateUploadUrl, ingest]
  );
};
