"use client";

import { useCallback, useReducer } from "react";
import { toast } from "sonner";

import {
  type UploadError,
  useActiveProjectId,
  useUploadArtifact,
} from "@/lib/api";

import { validateFile } from "./schema";
import { type UploadPhase, UploadProgress } from "./status";
import { UploadZone } from "./zone";

type State = {
  phase: UploadPhase;
  fileName: string | null;
  fileSize: number | null;
  message: string | null;
  error: UploadError | null;
};

type Action =
  | { type: "reset" }
  | { type: "select"; fileName: string; fileSize: number }
  | { type: "invalid"; fileName: string; fileSize: number; message: string }
  | { type: "uploading"; fileName: string; fileSize: number }
  | { type: "ingesting" }
  | { type: "done" }
  | { type: "fail"; error: UploadError };

const INITIAL: State = {
  phase: "idle",
  fileName: null,
  fileSize: null,
  message: null,
  error: null,
};

const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case "reset":
      return INITIAL;
    case "select":
      return {
        phase: "validating",
        fileName: action.fileName,
        fileSize: action.fileSize,
        message: null,
        error: null,
      };
    case "invalid":
      return {
        phase: "failed",
        fileName: action.fileName,
        fileSize: action.fileSize,
        message: action.message,
        error: { code: "validation", message: action.message },
      };
    case "uploading":
      return {
        phase: "uploading",
        fileName: action.fileName,
        fileSize: action.fileSize,
        message: null,
        error: null,
      };
    case "ingesting":
      return { ...state, phase: "ingesting" };
    case "done":
      return { ...state, phase: "done", message: "Analysis ready." };
    case "fail":
      return {
        ...state,
        phase: "failed",
        message: action.error.message,
        error: action.error,
      };
    default:
      return state;
  }
};

export const UploadCard = () => {
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const projectId = useActiveProjectId();
  const uploadArtifact = useUploadArtifact();
  const busy = state.phase === "uploading" || state.phase === "ingesting";

  const handleFile = useCallback(
    async (file: File) => {
      dispatch({ type: "select", fileName: file.name, fileSize: file.size });

      const issue = validateFile(file);
      if (issue) {
        dispatch({
          type: "invalid",
          fileName: file.name,
          fileSize: file.size,
          message: issue.message,
        });
        toast.error("File rejected", { description: issue.message });
        return;
      }

      if (!projectId) {
        const message = "Open a project before uploading.";
        dispatch({ type: "fail", error: { code: "validation", message } });
        toast.error("No project selected", { description: message });
        return;
      }

      dispatch({ type: "uploading", fileName: file.name, fileSize: file.size });
      const pending = toast.loading(`Uploading ${file.name}…`);

      const outcome = await uploadArtifact(file, projectId, () =>
        dispatch({ type: "ingesting" })
      );

      if (outcome.ok) {
        dispatch({ type: "done" });
        toast.success("Analysis ready", {
          id: pending,
          description: "Open the dashboard to review findings.",
        });
        return;
      }

      dispatch({ type: "fail", error: outcome.error });
      toast.error("Upload paused", {
        id: pending,
        description: outcome.error.message,
      });
    },
    [projectId, uploadArtifact]
  );

  return (
    <div className="mx-auto w-full max-w-md">
      {state.phase === "idle" ? (
        <UploadZone disabled={busy} onFile={handleFile} />
      ) : (
        <UploadProgress
          error={state.error}
          fileName={state.fileName}
          fileSize={state.fileSize}
          message={state.message}
          onReset={() => dispatch({ type: "reset" })}
          phase={state.phase}
        />
      )}
    </div>
  );
};
