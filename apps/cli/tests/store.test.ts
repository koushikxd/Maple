import { describe, expect, it } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { refreshToken, verifyOneTimeToken } from "../src/auth";
import { redact } from "../src/redact";
import { readStore, requireSession, writeStore } from "../src/store";

describe("credential store", () => {
  it("writes and reads credentials outside the repo path", async () => {
    const dir = join(import.meta.dir, ".tmp-store");
    const file = join(dir, "credentials.json");
    await rm(dir, { force: true, recursive: true });
    await mkdir(dir, { recursive: true });
    const store = {
      convexUrl: "http://127.0.0.1:3210",
      session: { expiresAt: 2000, sessionToken: "secret-session" },
      webUrl: "http://localhost:3000",
    };
    const written = await writeStore({ MAPLE_CONFIG_DIR: dir }, store, file);
    expect(written.isOk()).toBe(true);
    const read = await readStore({ MAPLE_CONFIG_DIR: dir }, file);
    expect(read.session?.sessionToken).toBe("secret-session");
  });

  it("detects expired sessions", () => {
    const result = requireSession(
      {
        convexUrl: "http://127.0.0.1:3210",
        session: { expiresAt: 1, sessionToken: "secret-session" },
        webUrl: "http://localhost:3000",
      },
      2
    );
    expect(result.isErr()).toBe(true);
  });

  it("refreshes a Convex JWT from the stored session", async () => {
    const calls: RequestInfo[] = [];
    const fetcher = ((input: RequestInfo | URL) => {
      calls.push(input as RequestInfo);
      return Promise.resolve(
        new Response(JSON.stringify({ expiresAt: 3000, token: "jwt-secret" }), {
          status: 200,
        })
      );
    }) as typeof fetch;
    const result = await refreshToken(
      fetcher,
      {
        convexUrl: "http://127.0.0.1:3210",
        session: { expiresAt: 2000, sessionToken: "session-secret" },
        webUrl: "http://localhost:3000",
      },
      1000
    );
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap().token).toBe("jwt-secret");
    expect(String(calls[0])).toContain("/api/auth/convex/token");
  });

  it("verifies a one-time login token into a stored session", async () => {
    const fetcher = ((_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(init?.body).toBe(JSON.stringify({ token: "ott-secret" }));
      return Promise.resolve(
        new Response(
          JSON.stringify({
            session: {
              expiresAt: "2026-06-01T00:00:00.000Z",
              token: "session-secret",
            },
          }),
          { status: 200 }
        )
      );
    }) as typeof fetch;

    const result = await verifyOneTimeToken(
      fetcher,
      "http://localhost:3000",
      "ott-secret"
    );

    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap().sessionToken).toBe("session-secret");
  });

  it("redacts secrets from loggable strings", () => {
    const message = redact(
      'Authorization: Bearer abc "token":"secret" "password":"pw"'
    );
    expect(message).not.toContain("abc");
    expect(message).not.toContain("secret");
    expect(message).not.toContain("pw");
    expect(message).toContain("[redacted]");
  });
});
