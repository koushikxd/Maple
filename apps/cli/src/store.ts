import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { err, ok, ResultAsync } from "neverthrow";
import { toError } from "./redact";
import type { CliError, Paths, Store } from "./types";

const DEFAULT_WEB_URL = "http://localhost:3000";
const DEFAULT_CONVEX_URL = "http://127.0.0.1:3210";

export const getPaths = (
  env: Record<string, string | undefined>,
  file?: string
): Paths => {
  const dir =
    env.MAPLE_CONFIG_DIR ??
    (env.XDG_CONFIG_HOME
      ? join(env.XDG_CONFIG_HOME, "maple")
      : join(env.HOME ?? ".", ".config", "maple"));
  return { dir, file: file ?? join(dir, "credentials.json") };
};

export const getDefaultStore = (
  env: Record<string, string | undefined>
): Store => ({
  webUrl: env.MAPLE_WEB_URL ?? DEFAULT_WEB_URL,
  convexUrl: env.MAPLE_CONVEX_URL ?? DEFAULT_CONVEX_URL,
});

const isStore = (value: unknown): value is Store => {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.webUrl === "string" && typeof record.convexUrl === "string"
  );
};

export const readStore = async (
  env: Record<string, string | undefined>,
  file?: string
): Promise<Store> => {
  const paths = getPaths(env, file);
  try {
    const raw = await readFile(paths.file, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return isStore(parsed) ? parsed : getDefaultStore(env);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return getDefaultStore(env);
    }
    return getDefaultStore(env);
  }
};

export const writeStore = (
  env: Record<string, string | undefined>,
  store: Store,
  file?: string
): ResultAsync<Store, CliError> =>
  ResultAsync.fromPromise(
    (async () => {
      const paths = getPaths(env, file);
      await mkdir(dirname(paths.file), { recursive: true, mode: 0o700 });
      await writeFile(paths.file, `${JSON.stringify(store, null, 2)}\n`, {
        mode: 0o600,
      });
      return store;
    })(),
    (error) => toError("config", error)
  );

export const requireSession = (store: Store, now: number) => {
  if (!store.session) {
    return err({ code: "auth" as const, message: "Run `maple login` first." });
  }
  if (store.session.expiresAt <= now) {
    return err({
      code: "auth" as const,
      message: "Stored login expired. Run `maple login` again.",
    });
  }
  return ok(store.session);
};
