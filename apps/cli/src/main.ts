#!/usr/bin/env bun
import { spawn } from "node:child_process";
import { err, ok } from "neverthrow";
import { parseArgs } from "./args";
import { waitForLogin } from "./auth";
import { createClient } from "./client";
import { getCall, isNoAuthCommand, runApiCommand, runUpload } from "./commands";
import { getGroupHelp, getHelp } from "./help";
import {
  createProgress,
  getMode,
  render,
  writeError,
  writeJson,
} from "./output";
import { installSkill } from "./skill";
import { readStore } from "./store";
import type { Deps, Io, Outcome } from "./types";

const openUrl = (url: string): Promise<void> => {
  const command = process.platform === "darwin" ? "open" : "xdg-open";
  return new Promise((resolve, reject) => {
    const proc = spawn(command, [url], { detached: true, stdio: "ignore" });
    proc.once("error", reject);
    proc.once("spawn", () => {
      proc.unref();
      resolve();
    });
  });
};

export const run = async (deps: Deps): Promise<number> => {
  const parsed = parseArgs(deps.io.argv);
  if (parsed.isErr()) {
    writeError(deps.io, parsed.error, "json", "stdout");
    return 1;
  }
  const mode = getMode(deps.io, parsed.value.json);
  const progress = createProgress(deps.io, mode);
  const store = await readStore(deps.io.env, parsed.value.config);
  const parts = parsed.value.command;

  let outcome: Outcome;
  if (parts.length === 0 || parts[0] === "help") {
    outcome = ok(getHelp());
  } else if (parts.includes("--help")) {
    outcome = ok(getGroupHelp(parts[0] ?? ""));
  } else if (parts[0] === "login") {
    outcome = await waitForLogin(
      deps,
      store,
      parsed.value.config,
      progress
    ).map((next) => ({
      title: "Login",
      data: {
        authenticated: true,
        convexUrl: next.convexUrl,
        webUrl: next.webUrl,
      },
    }));
  } else if (parts[0] === "skills") {
    outcome = await installSkill(parts);
  } else if (isNoAuthCommand(parts)) {
    outcome = err({ code: "usage", message: "Unknown command." });
  } else {
    const call = parts[0] === "upload" ? ok(null) : getCall(parts);
    if (call.isErr()) {
      outcome = err(call.error);
    } else {
      const client = await createClient(store, deps.now(), deps.fetch);
      if (client.isErr()) {
        outcome = err(client.error);
      } else {
        outcome =
          parts[0] === "upload"
            ? await runUpload(client.value, parts, progress)
            : await runApiCommand(client.value, parts, progress);
      }
    }
  }

  if (outcome.isErr()) {
    writeError(deps.io, outcome.error, mode);
    return 1;
  }
  if (mode === "json") {
    writeJson(deps.io, outcome.value.data);
  } else {
    render(deps.io, outcome.value);
  }
  return 0;
};

const io: Io = {
  argv: process.argv.slice(2),
  env: process.env,
  stderr: process.stderr,
  stdin: new ReadableStream<Uint8Array>(),
  stdout: process.stdout,
};

if (import.meta.main) {
  const code = await run({
    fetch,
    io,
    now: () => Date.now(),
    open: openUrl,
    random: () => crypto.randomUUID(),
  });
  process.exit(code);
}
