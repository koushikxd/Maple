/**
 * Single import surface for the typed Convex client layer. Each domain module
 * exports thin hook wrappers around `useQuery` / `useMutation` / `useAction`
 * bound to the generated `@workspace/api/api` reference. Convex live queries
 * provide reactivity — there is no client cache or store here.
 */
export { useActiveProjectId } from "./active-project";
export * from "./artifacts";
export * from "./assistant";
export * from "./connections";
export * from "./dashboard";
export * from "./findings";
export * from "./jobs";
export * from "./projects";
export * from "./reports";
export * from "./runs";
export * from "./search";
export * from "./secrets";
export type {
  UploadError,
  UploadErrorCode,
  UploadOutcome,
  UploadResult,
} from "./upload";
export { useUploadArtifact } from "./upload";
