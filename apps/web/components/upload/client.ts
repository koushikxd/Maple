export type UploadErrorCode =
  | "backend-not-ready"
  | "not-authenticated"
  | "validation"
  | "network";

export type UploadError = {
  code: UploadErrorCode;
  message: string;
};

export type UploadResult = {
  artifactId: string;
  runId: string | null;
};

export type UploadOutcome =
  | { ok: true; value: UploadResult }
  | { ok: false; error: UploadError };

const BACKEND_NOT_READY: UploadError = {
  code: "backend-not-ready",
  message:
    "Ingest pipeline lands when `artifacts.generateUploadUrl` and a public ingest action ship. The UI is wired and waiting.",
};

export const uploadArtifact = async (
  _file: File,
  _projectId: string
): Promise<UploadOutcome> => {
  await new Promise((resolve) => setTimeout(resolve, 350));
  return { ok: false, error: BACKEND_NOT_READY };
};
