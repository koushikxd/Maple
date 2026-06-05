/**
 * Active-project selection lives in a cookie, not the URL. The server layout
 * reads it to resolve which project to scope a request to; the client writes it
 * when the user switches projects in the sidebar. This is the single source of
 * truth for "which project am I in" — domain hooks read it via the
 * `ActiveProjectProvider` context, the server reads it from the cookie jar.
 */
export const ACTIVE_PROJECT_COOKIE = "cruize.active_project";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Persist the active project. Client-only — touches `document.cookie`. */
export const writeActiveProjectCookie = (projectId: string) => {
  // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API lacks full cross-browser support; this same-site write is read back server-side in the app layout.
  document.cookie = `${ACTIVE_PROJECT_COOKIE}=${projectId}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
};
