"use client";

import { FileUpIcon, InfoIcon } from "lucide-react";
import { useCallback, useReducer } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";

import { type UploadError, uploadArtifact } from "./client";
import { validateFile } from "./schema";
import { type UploadPhase, UploadStatus } from "./status";
import { UploadZone } from "./zone";

type State = {
  phase: UploadPhase;
  fileName: string | null;
  message: string | null;
  error: UploadError | null;
};

type Action =
  | { type: "reset" }
  | { type: "select"; fileName: string }
  | { type: "invalid"; fileName: string; message: string }
  | { type: "uploading"; fileName: string }
  | { type: "ingesting" }
  | { type: "done" }
  | { type: "fail"; error: UploadError };

const INITIAL: State = {
  phase: "idle",
  fileName: null,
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
        message: null,
        error: null,
      };
    case "invalid":
      return {
        phase: "failed",
        fileName: action.fileName,
        message: action.message,
        error: { code: "validation", message: action.message },
      };
    case "uploading":
      return {
        phase: "uploading",
        fileName: action.fileName,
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

const PROJECT_ID_PLACEHOLDER = "pending";

export const UploadCard = () => {
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const busy = state.phase === "uploading" || state.phase === "ingesting";

  const handleFile = useCallback(async (file: File) => {
    dispatch({ type: "select", fileName: file.name });

    const issue = validateFile(file);
    if (issue) {
      dispatch({
        type: "invalid",
        fileName: file.name,
        message: issue.message,
      });
      toast.error("File rejected", { description: issue.message });
      return;
    }

    dispatch({ type: "uploading", fileName: file.name });
    const pending = toast.loading(`Uploading ${file.name}…`);

    const outcome = await uploadArtifact(file, PROJECT_ID_PLACEHOLDER);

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
  }, []);

  return (
    <div className="mx-auto w-full max-w-xl rounded-[2rem] bg-neutral-800 px-px pt-2 pb-px text-neutral-50 shadow-xl sm:pt-3">
      <div className="flex flex-col gap-1 px-6 pt-4 pb-6">
        <div className="flex items-center gap-2">
          <FileUpIcon aria-hidden className="size-5" />
          <h1 className="font-semibold text-xl tracking-tight">Upload File</h1>
        </div>
        <p className="text-neutral-400 text-sm">
          Please drop a performance test file here to start the analysis.
        </p>
      </div>
      <Card className="rounded-[2rem] bg-card p-6 text-card-foreground shadow-inner">
        <CardContent className="grid gap-4 p-0">
          <UploadZone disabled={busy} onFile={handleFile} />
          <UploadStatus
            fileName={state.fileName}
            message={state.message}
            phase={state.phase}
          />
          {state.error?.code === "backend-not-ready" ? (
            <Alert>
              <InfoIcon aria-hidden />
              <AlertTitle>Ingest pipeline lands next.</AlertTitle>
              <AlertDescription>
                The UI is fully wired. Once{" "}
                <code className="font-mono text-xs">
                  artifacts.generateUploadUrl
                </code>{" "}
                and the public ingest action ship, this flow runs end-to-end
                with no UI change.
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
};
