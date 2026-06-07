import { describe, expect, it } from "bun:test";
import { parseArgs } from "../src/args";
import { getCall } from "../src/commands";
import { run } from "../src/main";
import { getMode, writeJson } from "../src/output";
import type { Io } from "../src/types";

const getIo = (isTTY?: boolean) => {
  let out = "";
  let err = "";
  const io: Io = {
    argv: [],
    env: {},
    stderr: {
      write: (value) => {
        err += value;
      },
    },
    stdin: new ReadableStream<Uint8Array>(),
    stdout: {
      isTTY,
      write: (value) => {
        out += value;
      },
    },
  };
  return { io, getErr: () => err, getOut: () => out };
};

describe("args", () => {
  it("parses json flag and command", () => {
    const args = parseArgs(["--json", "projects", "list"]);
    expect(args.isOk()).toBe(true);
    expect(args._unsafeUnwrap()).toEqual({
      command: ["projects", "list"],
      json: true,
    });
  });

  it("rejects unknown commands", () => {
    const call = getCall(["missing", "list"]);
    expect(call.isErr()).toBe(true);
    expect(call._unsafeUnwrapErr().code).toBe("usage");
  });

  it("chooses json for pipes or forced output", () => {
    expect(getMode(getIo(false).io, false)).toBe("json");
    expect(getMode(getIo(true).io, true)).toBe("json");
    expect(getMode(getIo(true).io, false)).toBe("text");
  });

  it("emits valid parseable json", () => {
    const io = getIo(false);
    writeJson(io.io, { ok: true });
    expect(JSON.parse(io.getOut())).toEqual({ ok: true });
  });

  it("prints group help without requiring auth", async () => {
    const io = getIo(false);
    const code = await run({
      fetch,
      io: { ...io.io, argv: ["reports", "--help", "--json"] },
      now: () => Date.now(),
      open: () => Promise.resolve(),
      random: () => "state",
    });

    expect(code).toBe(0);
    expect(JSON.parse(io.getOut()).commands).toContain(
      "maple reports get <reportId>"
    );
  });

  it("writes json-mode runtime errors to stderr", async () => {
    const io = getIo(false);
    const code = await run({
      fetch,
      io: { ...io.io, argv: ["reports", "get", "--json"] },
      now: () => Date.now(),
      open: () => Promise.resolve(),
      random: () => "state",
    });

    expect(code).toBe(1);
    expect(io.getOut()).toBe("");
    expect(JSON.parse(io.getErr()).error).toMatchObject({
      code: "usage",
      message: "Missing required <reportId>.",
    });
  });
});
