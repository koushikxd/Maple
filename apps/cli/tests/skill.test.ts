import { describe, expect, it } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/main";
import { MAPLE_SKILL } from "../src/skill";
import type { Io } from "../src/types";

const getIo = (argv: string[]) => {
  let out = "";
  let error = "";
  const io: Io = {
    argv,
    env: {},
    stderr: {
      write: (value) => {
        error += value;
      },
    },
    stdin: new ReadableStream<Uint8Array>(),
    stdout: {
      write: (value) => {
        out += value;
      },
    },
  };
  return { io, getError: () => error, getOut: () => out };
};

describe("skill installer", () => {
  it("keeps the embedded skill in sync with the repo skill", async () => {
    const root = join(import.meta.dir, "../../..");
    const source = await readFile(
      join(root, "skills/maple-cli/SKILL.md"),
      "utf8"
    );
    expect(MAPLE_SKILL).toBe(source);
  });

  it("installs the skill without requiring auth", async () => {
    const dir = await mkdtemp(join(tmpdir(), "maple-skill-"));
    const target = join(dir, ".agents/skills/maple-cli/SKILL.md");
    const io = getIo(["skills", "install", "--path", target, "--json"]);

    try {
      const code = await run({
        fetch,
        io: io.io,
        now: () => Date.now(),
        open: () => Promise.resolve(),
        random: () => "state",
      });

      expect(code).toBe(0);
      expect(io.getError()).toBe("");
      expect(await readFile(target, "utf8")).toBe(MAPLE_SKILL);
      expect(JSON.parse(io.getOut())).toMatchObject({ skill: "maple-cli" });
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});
