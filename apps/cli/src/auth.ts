import { createServer } from "node:http";
import { err, ok, type Result, ResultAsync } from "neverthrow";
import { redact, toError } from "./redact";
import { requireSession, writeStore } from "./store";
import type {
  CliError,
  Deps,
  Progress,
  Session,
  Store,
  StoredToken,
} from "./types";

const CALLBACK_TIMEOUT_MS = 180_000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const JWT_TTL_MS = 15 * 60 * 1000;

const parseToken = (value: unknown): Result<StoredToken, CliError> => {
  if (value === null || typeof value !== "object") {
    return err({
      code: "server",
      message: "Convex token response was not an object.",
    });
  }
  const record = value as Record<string, unknown>;
  if (typeof record.token !== "string") {
    return err({
      code: "server",
      message: "Convex token response did not include a token.",
    });
  }
  return ok({
    token: record.token,
    expiresAt:
      typeof record.expiresAt === "number"
        ? record.expiresAt
        : Date.now() + JWT_TTL_MS,
  });
};

export const refreshToken = (
  fetcher: typeof fetch,
  store: Store,
  now: number
): ResultAsync<StoredToken, CliError> => {
  const session = requireSession(store, now);
  if (session.isErr()) {
    return ResultAsync.fromSafePromise(Promise.resolve(session)).andThen(
      (value) => value
    );
  }
  return ResultAsync.fromPromise(
    fetcher(`${store.webUrl}/api/auth/convex/token`, {
      headers: {
        Authorization: `Bearer ${session.value.sessionToken}`,
      },
      method: "GET",
    }),
    (error) => toError("network", error)
  ).andThen((response) => {
    if (!response.ok) {
      const error: CliError = {
        code: "auth",
        message: `Could not mint a Convex JWT from the stored session (${response.status}).`,
      };
      return err(error);
    }
    return ResultAsync.fromPromise(response.json(), (error) =>
      toError("server", error)
    ).andThen((value) => parseToken(value));
  });
};

export const getLoginUrl = (
  webUrl: string,
  port: number,
  state: string
): string => {
  const url = new URL("/cli/auth", webUrl);
  url.searchParams.set("callback", `http://127.0.0.1:${port}/callback`);
  url.searchParams.set("state", state);
  return url.toString();
};

const parseSession = (value: unknown): Result<Session, CliError> => {
  if (value === null || typeof value !== "object") {
    return err({
      code: "server",
      message: "One-time token verification response was not an object.",
    });
  }
  const record = value as Record<string, unknown>;
  const session = record.session;
  if (session === null || typeof session !== "object") {
    return err({
      code: "server",
      message:
        "One-time token verification response did not include a session.",
    });
  }
  const data = session as Record<string, unknown>;
  if (typeof data.token !== "string") {
    return err({
      code: "server",
      message:
        "One-time token verification response did not include a session token.",
    });
  }
  let expiresAt = Date.now() + SESSION_TTL_MS;
  if (typeof data.expiresAt === "string") {
    expiresAt = Date.parse(data.expiresAt);
  } else if (data.expiresAt instanceof Date) {
    expiresAt = data.expiresAt.getTime();
  }
  return ok({
    expiresAt,
    sessionToken: data.token,
  });
};

export const verifyOneTimeToken = (
  fetcher: typeof fetch,
  webUrl: string,
  token: string
): ResultAsync<Session, CliError> =>
  ResultAsync.fromPromise(
    fetcher(`${webUrl}/api/auth/one-time-token/verify`, {
      body: JSON.stringify({ token }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    }),
    (error) => toError("network", error)
  )
    .andThen((response) => {
      if (!response.ok) {
        const error: CliError = {
          code: "auth",
          message: `Could not verify the CLI login token (${response.status}).`,
        };
        return err(error);
      }
      return ResultAsync.fromPromise(response.json(), (error) =>
        toError("server", error)
      );
    })
    .andThen((body) => parseSession(body));

export const waitForLogin = (
  deps: Deps,
  store: Store,
  file: string | undefined,
  progress?: Progress
): ResultAsync<Store, CliError> =>
  ResultAsync.fromPromise(
    new Promise<Store>((resolve, reject) => {
      const state = deps.random();
      const server = createServer((request, response) => {
        const url = new URL(request.url ?? "/", "http://127.0.0.1");
        if (url.pathname !== "/callback") {
          response.writeHead(404);
          response.end("Not found");
          return;
        }
        if (url.searchParams.get("state") !== state) {
          response.writeHead(400);
          response.end("State mismatch");
          reject(new Error("Login state mismatch."));
          server.close();
          return;
        }
        const error = url.searchParams.get("error");
        if (error) {
          response.writeHead(400);
          response.end("Maple CLI login failed.");
          reject(new Error(redact(error)));
          server.close();
          return;
        }
        const ott = url.searchParams.get("ott");
        if (!ott) {
          response.writeHead(400);
          response.end("Missing CLI one-time token.");
          reject(new Error("Login callback did not include a one-time token."));
          server.close();
          return;
        }
        const nextWebUrl = url.searchParams.get("webUrl") ?? store.webUrl;
        progress?.step("Verifying browser login...");
        verifyOneTimeToken(deps.fetch, nextWebUrl, ott).match(
          (session) => {
            response.writeHead(200, { "content-type": "text/plain" });
            response.end("Maple CLI login complete. You can close this tab.");
            resolve({
              webUrl: nextWebUrl,
              convexUrl: url.searchParams.get("convexUrl") ?? store.convexUrl,
              session,
            });
            server.close();
          },
          (failure) => {
            response.writeHead(400);
            response.end("Maple CLI login failed.");
            reject(new Error(failure.message));
            server.close();
          }
        );
      });
      const timeout = setTimeout(() => {
        server.close();
        reject(new Error("Timed out waiting for browser login."));
      }, CALLBACK_TIMEOUT_MS);
      server.on("close", () => clearTimeout(timeout));
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (address === null || typeof address === "string") {
          reject(new Error("Could not bind localhost login callback."));
          server.close();
          return;
        }
        const url = getLoginUrl(store.webUrl, address.port, state);
        progress?.step("Opening browser login...");
        progress?.step(`If the browser does not open, visit: ${url}`);
        deps.open(url).catch((error: unknown) => {
          progress?.step(`Browser launch failed: ${redact(String(error))}`);
          progress?.step(`Waiting for manual login at: ${url}`);
        });
      });
    }),
    (error) => toError("auth", error)
  ).andThen((next) => {
    progress?.step("Saving CLI session...");
    return writeStore(deps.io.env, next, file);
  });
