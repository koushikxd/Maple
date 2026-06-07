import { describe, expect, it } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { api } from "@workspace/api/api";
import { getCall, runApiCommand, runUpload } from "../src/commands";
import type { Client } from "../src/types";

describe("convex command mapping", () => {
  it("maps projects list to the generated api reference", () => {
    const call = getCall(["projects", "list"]);
    expect(call.isOk()).toBe(true);
    expect(call._unsafeUnwrap()).toMatchObject({
      args: {},
      kind: "query",
      ref: api.projects.list,
    });
  });

  it("maps report generation to an action with expected args", () => {
    const call = getCall([
      "reports",
      "generate",
      "--project",
      "p1",
      "--run",
      "r1",
      "--baselines",
      "b1,b2",
    ]);
    expect(call.isOk()).toBe(true);
    expect(call._unsafeUnwrap()).toMatchObject({
      args: { baselineIds: ["b1", "b2"], projectId: "p1", runId: "r1" },
      kind: "action",
      ref: api.reports.generate,
    });
  });

  it("does not expose assistant.ask", () => {
    const call = getCall(["assistant", "ask", "--project", "p1"]);
    expect(call.isErr()).toBe(true);
  });

  it("rejects missing positional ids before reaching Convex", () => {
    const call = getCall(["reports", "get"]);

    expect(call.isErr()).toBe(true);
    expect(call._unsafeUnwrapErr()).toMatchObject({
      code: "usage",
      message: "Missing required <reportId>.",
    });
  });

  it("rejects invalid numeric Prometheus windows locally", () => {
    const call = getCall([
      "search",
      "prometheus",
      "--project",
      "p1",
      "--query",
      "up",
      "--start",
      "soon",
    ]);

    expect(call.isErr()).toBe(true);
    expect(call._unsafeUnwrapErr()).toMatchObject({
      code: "usage",
      message: "--start must be a number.",
    });
  });

  it("dispatches mapped calls through the client seam", async () => {
    const calls: unknown[] = [];
    const client: Client = {
      call: (call) => {
        calls.push(call);
        return Promise.resolve([{ _id: "p1", name: "Demo" }]);
      },
      upload: () => Promise.resolve({ storageId: "s1" }),
    };
    const result = await runApiCommand(client, ["projects", "list"]);
    expect(result.isOk()).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ kind: "query", ref: api.projects.list });
  });

  it("orchestrates upload and preserves parse-failure runId null", async () => {
    const dir = await mkdtemp(join(tmpdir(), "maple-upload-"));
    const file = join(dir, "bad-k6.json");
    await writeFile(file, "{}\n");
    const calls: unknown[] = [];
    const client: Client = {
      call: (call) => {
        calls.push(call);
        if (calls.length === 1) {
          return Promise.resolve("http://upload.test");
        }
        return Promise.resolve({
          artifactId: "a1",
          counts: { extracts: 0, metrics: 0, series: 0 },
          error: { message: "artifact could not be parsed" },
          runId: null,
        });
      },
      upload: (url) => {
        calls.push({ url });
        return Promise.resolve({ storageId: "storage1" });
      },
    };
    const result = await runUpload(client, ["upload", file, "--project", "p1"]);
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap().data).toMatchObject({ runId: null });
    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({ ref: api.ingest.generateUploadUrl });
    expect(calls[2]).toMatchObject({ ref: api.ingest.upload });
  });

  it("writes upload progress to the provided progress sink", async () => {
    const dir = await mkdtemp(join(tmpdir(), "maple-upload-"));
    const file = join(dir, "good-k6.json");
    await writeFile(file, "{}\n");
    const labels: string[] = [];
    let calls = 0;
    const client: Client = {
      call: () => {
        calls += 1;
        if (calls === 1) {
          return Promise.resolve("http://upload.test");
        }
        return Promise.resolve({
          artifactId: "a1",
          counts: { extracts: 0, metrics: 0, series: 0 },
          runId: "r1",
        });
      },
      upload: () => Promise.resolve({ storageId: "storage1" }),
    };

    const result = await runUpload(
      client,
      ["upload", file, "--project", "p1"],
      { step: (label) => labels.push(label) }
    );

    expect(result.isOk()).toBe(true);
    expect(labels).toEqual([
      "Requesting upload URL...",
      "Uploading k6 result file...",
      "Ingesting uploaded artifact...",
    ]);
  });
});
