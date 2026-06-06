import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "@/_generated/api";
import type { Id } from "@/_generated/dataModel";
import { k6Quickpizza } from "@/fixtures/ingest.fixture";
import { type IngestOutput, type PersistIngestArgs, upload } from "@/ingest";
import {
  MAX_EXTRACT_TEXT,
  MAX_EXTRACTS,
  MAX_SERIES_POINTS,
} from "@/report/ingest.report";
import {
  createTest,
  getDoc,
  seedConnection,
  seedProject,
  seedUser,
} from "./harness.helper";

const k6 = structuredClone(k6Quickpizza) as unknown as IngestOutput;
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
const uploadHandler = upload as unknown as {
  _handler: (
    ctx: {
      runMutation: ReturnType<typeof vi.fn>;
      runQuery: ReturnType<typeof vi.fn>;
      storage: {
        get: ReturnType<typeof vi.fn>;
      };
    },
    args: {
      projectId: Id<"projects">;
      storageId: Id<"_storage">;
      name: string;
    }
  ) => Promise<unknown>;
};

const getArtifact = (
  storageId: Id<"_storage">,
  connectionId?: Id<"connections">
): PersistIngestArgs["artifact"] => ({
  ...(connectionId === undefined ? {} : { connectionId }),
  storageId,
  source: "k6",
  kind: "upload",
  name: "quickpizza.jsonl",
  contentType: "application/jsonl",
  checksum: "sha256:test",
  size: 4096,
});

const getRows = async <T extends string>(
  t: ReturnType<typeof createTest>,
  table: T
) => await t.run(async (ctx) => await ctx.db.query(table as never).collect());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("ingest behavior", () => {
  it("generates an upload URL for an authenticated user without product writes", async () => {
    const t = createTest();
    const { client } = await seedUser(t);
    const url = await client.mutation(api.ingest.generateUploadUrl, {});

    expect(url).toContain("/api/storage/upload");
    await expect(getRows(t, "artifacts")).resolves.toEqual([]);
    await expect(getRows(t, "runs")).resolves.toEqual([]);
  });

  it("rejects upload URL generation without authentication", async () => {
    const t = createTest();

    await expect(t.mutation(api.ingest.generateUploadUrl, {})).rejects.toThrow(
      "Not authenticated"
    );
  });

  it("persists a validated worker fixture into artifact, run, metric, series, and extract rows", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const connectionId = await seedConnection(client, projectId, {
      config: { kind: "upload" },
    });
    const storageId = await client.run(
      async (ctx) =>
        await ctx.storage.store(
          new Blob(["quickpizza"], { type: "application/jsonl" })
        )
    );
    const result = await client.mutation(internal.ingest.persist, {
      authId: user._id,
      projectId,
      artifact: getArtifact(storageId, connectionId),
      result: {
        ok: true,
        output: k6,
      },
    });

    await expect(getDoc(client, result.artifactId)).resolves.toMatchObject({
      projectId,
      connectionId,
      storageId,
      status: "ready",
    });
    await expect(
      getDoc(client, result.runId as Id<"runs">)
    ).resolves.toMatchObject({
      projectId,
      artifactId: result.artifactId,
      source: "k6",
      status: "ready",
      summary: k6.run.summary,
    });
    await expect(getRows(t, "metrics")).resolves.toHaveLength(3);
    await expect(getRows(t, "series")).resolves.toHaveLength(3);
    await expect(getRows(t, "extracts")).resolves.toHaveLength(4);
    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 1,
      metrics: 3,
      series: 3,
      extracts: 4,
    });
  });

  it("reuses existing persisted rows for the same uploaded storage artifact", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const storageId = await client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );
    const args = {
      authId: user._id,
      projectId,
      artifact: getArtifact(storageId),
      result: {
        ok: true,
        output: k6,
      },
    } satisfies PersistIngestArgs;
    const first = await client.mutation(internal.ingest.persist, args);
    const second = await client.mutation(internal.ingest.persist, args);

    expect(second).toEqual({
      artifactId: first.artifactId,
      runId: first.runId,
      counts: {
        artifacts: 0,
        runs: 0,
        metrics: 0,
        series: 0,
        extracts: 0,
      },
    });
    await expect(getRows(t, "artifacts")).resolves.toHaveLength(1);
    await expect(getRows(t, "runs")).resolves.toHaveLength(1);
  });

  it("rejects cross-project child references before writing", async () => {
    const t = createTest();
    const owner = await seedUser(t);
    const other = await seedUser(t, { email: "other@example.test" });
    const projectId = await seedProject(owner.client, owner.user._id);
    const otherProjectId = await seedProject(other.client, other.user._id, {
      name: "Other",
      slug: "other",
    });
    const otherConnectionId = await seedConnection(
      other.client,
      otherProjectId
    );
    const storageId = await owner.client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );

    await expect(
      owner.client.mutation(internal.ingest.persist, {
        authId: owner.user._id,
        projectId,
        artifact: getArtifact(storageId, otherConnectionId),
        result: {
          ok: true,
          output: k6,
        },
      })
    ).rejects.toThrow("Connection not found");
    await expect(getRows(t, "artifacts")).resolves.toHaveLength(0);
    await expect(getRows(t, "runs")).resolves.toHaveLength(0);
  });

  it("marks failed ingest state without persisting raw worker details", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const storageId = await client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );
    const result = await client.mutation(internal.ingest.persist, {
      authId: user._id,
      projectId,
      artifact: getArtifact(storageId),
      result: {
        ok: false,
        run: k6.run,
        error: {
          code: "parse_error",
          message: "artifact could not be parsed",
          detail:
            "signed_url=https://user:pass@files.test Authorization Bearer cookie",
        },
      },
    });
    const artifact = await getDoc(client, result.artifactId);
    const run = await getDoc(client, result.runId as Id<"runs">);
    const stored = JSON.stringify({ artifact, run });

    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 1,
      metrics: 0,
      series: 0,
      extracts: 0,
    });
    expect(artifact).toMatchObject({
      status: "failed",
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
      },
    });
    expect(run).toMatchObject({
      status: "failed",
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
      },
    });
    expect(stored).not.toContain("signed_url");
    expect(stored).not.toContain("Authorization");
    expect(stored).not.toContain("Bearer");
    expect(stored).not.toContain("cookie");
    expect(stored).not.toContain("user:pass");
  });

  it("rejects invalid worker output before writing database rows", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const storageId = await client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );
    const invalid = {
      ...k6,
      series: [
        {
          ...k6.series[0],
          metricIndex: 99,
        },
      ],
    } satisfies IngestOutput;

    await expect(
      client.mutation(internal.ingest.persist, {
        authId: user._id,
        projectId,
        artifact: getArtifact(storageId),
        result: {
          ok: true,
          output: invalid,
        },
      })
    ).rejects.toThrow("series metricIndex");
    await expect(getRows(t, "artifacts")).resolves.toHaveLength(0);
    await expect(getRows(t, "runs")).resolves.toHaveLength(0);
  });

  it("enforces deterministic bounds for series chunks and extracts", async () => {
    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const storageId = await client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );
    const persist = async (output: IngestOutput) =>
      await client.mutation(internal.ingest.persist, {
        authId: user._id,
        projectId,
        artifact: getArtifact(storageId),
        result: {
          ok: true,
          output,
        },
      });

    await expect(
      persist({
        ...k6,
        series: [
          {
            ...k6.series[0],
            points: Array.from(
              { length: MAX_SERIES_POINTS + 1 },
              (_, index) => ({
                t: k6.run.startedAt + index,
                v: index,
              })
            ),
          },
        ],
      })
    ).rejects.toThrow(`${MAX_SERIES_POINTS} points`);

    await expect(
      persist({
        ...k6,
        extracts: Array.from({ length: MAX_EXTRACTS + 1 }, (_, index) => ({
          ...k6.extracts[0],
          index,
        })),
      })
    ).rejects.toThrow(`${MAX_EXTRACTS} items`);

    await expect(
      persist({
        ...k6,
        extracts: [
          {
            ...k6.extracts[0],
            text: "x".repeat(MAX_EXTRACT_TEXT + 1),
          },
        ],
      })
    ).rejects.toThrow(`${MAX_EXTRACT_TEXT} chars`);
  });

  it("uploads through Convex storage, worker client, and persistence", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const storageId = await client.run(
      async (ctx) =>
        await ctx.storage.store(
          new Blob(["quickpizza"], { type: "application/jsonl" })
        )
    );
    const fetchWorker = vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({
        name: "quickpizza.jsonl",
        payload: { kind: "url" },
        source: "k6",
      });
      expect(typeof body.payload.url).toBe("string");

      return new Response(JSON.stringify({ ok: true, data: k6 }), {
        headers: { "content-type": "application/json" },
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchWorker);

    const result = await client.action(api.ingest.upload, {
      projectId,
      storageId,
      name: "quickpizza.jsonl",
    });

    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 1,
      metrics: 3,
      series: 3,
      extracts: 4,
    });
    expect(fetchWorker).toHaveBeenCalledWith(
      "http://worker.test/ingest",
      expect.objectContaining({ method: "POST" })
    );
    await expect(getDoc(client, result.artifactId)).resolves.toMatchObject({
      projectId,
      storageId,
      status: "ready",
    });
  });

  it("rejects oversized uploads before reading storage or calling the worker", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const projectId = "projects:oversized" as Id<"projects">;
    const storageId = "10000_storage" as Id<"_storage">;
    const runQuery = vi.fn(async () => ({
      authId: "auth:owner",
      metadata: {
        sha256: "oversized",
        size: MAX_UPLOAD_BYTES + 1,
      },
    }));
    const storageGet = vi.fn();
    const fetchWorker = vi.fn();
    vi.stubGlobal("fetch", fetchWorker);

    await expect(
      uploadHandler._handler(
        {
          runMutation: vi.fn(),
          runQuery,
          storage: {
            get: storageGet,
          },
        },
        {
          projectId,
          storageId,
          name: "oversized.jsonl",
        }
      )
    ).rejects.toThrow("Upload exceeds maximum allowed size");
    expect(runQuery).toHaveBeenCalledWith(expect.anything(), {
      projectId,
      storageId,
    });
    expect(storageGet).not.toHaveBeenCalled();
    expect(fetchWorker).not.toHaveBeenCalled();
  });

  it("rejects upload before worker call when the connection belongs to another project", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const t = createTest();
    const owner = await seedUser(t);
    const other = await seedUser(t, { email: "other@example.test" });
    const projectId = await seedProject(owner.client, owner.user._id);
    const otherProjectId = await seedProject(other.client, other.user._id, {
      name: "Other",
      slug: "other",
    });
    const otherConnectionId = await seedConnection(
      other.client,
      otherProjectId
    );
    const storageId = await owner.client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );
    const fetchWorker = vi.fn();
    vi.stubGlobal("fetch", fetchWorker);

    await expect(
      owner.client.action(api.ingest.upload, {
        projectId,
        connectionId: otherConnectionId,
        storageId,
        name: "quickpizza.jsonl",
      })
    ).rejects.toThrow("Connection not found");
    expect(fetchWorker).not.toHaveBeenCalled();
    await expect(getRows(t, "artifacts")).resolves.toHaveLength(0);
  });

  it("persists safe failed state for worker parse failures during upload", async () => {
    vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");

    const t = createTest();
    const { client, user } = await seedUser(t);
    const projectId = await seedProject(client, user._id);
    const storageId = await client.run(
      async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: false,
              error: {
                code: "parse_error",
                message: "artifact could not be parsed",
                detail: "raw payload Authorization Bearer cookie",
              },
            }),
            {
              headers: { "content-type": "application/json" },
              status: 400,
            }
          )
      )
    );

    const result = await client.action(api.ingest.upload, {
      projectId,
      storageId,
      name: "quickpizza.jsonl",
    });
    const artifact = await getDoc(client, result.artifactId);

    expect(result.counts).toEqual({
      artifacts: 1,
      runs: 0,
      metrics: 0,
      series: 0,
      extracts: 0,
    });
    expect(artifact).toMatchObject({
      status: "failed",
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
      },
    });
    expect(JSON.stringify(artifact)).not.toContain("Authorization");
    expect(JSON.stringify(artifact)).not.toContain("Bearer");
    expect(JSON.stringify(artifact)).not.toContain("cookie");
  });

  it("persists a failed artifact for client-side worker errors instead of throwing", async () => {
    // schema (valid JSON, wrong shape) and json (unparseable body) errors used
    // to throw out of toIngestResult, leaving no artifact record. They must now
    // persist a failed artifact like every other worker-error kind.
    const cases = [
      {
        name: "schema",
        response: new Response(
          JSON.stringify({ ok: true, data: { bogus: 1 } }),
          {
            headers: { "content-type": "application/json" },
            status: 200,
          }
        ),
      },
      {
        name: "json",
        response: new Response("not json at all", {
          headers: { "content-type": "application/json" },
          status: 200,
        }),
      },
    ];

    for (const testCase of cases) {
      vi.stubEnv("CRUIZE_WORKER_URL", "http://worker.test");
      const t = createTest();
      const { client, user } = await seedUser(t);
      const projectId = await seedProject(client, user._id);
      const storageId = await client.run(
        async (ctx) => await ctx.storage.store(new Blob(["quickpizza"]))
      );
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => testCase.response.clone())
      );

      const result = await client.action(api.ingest.upload, {
        projectId,
        storageId,
        name: "quickpizza.jsonl",
      });
      const artifact = await getDoc(client, result.artifactId);

      expect(result.runId, testCase.name).toBeNull();
      expect(artifact, testCase.name).toMatchObject({ status: "failed" });
      expect(artifact?.error, testCase.name).toBeDefined();
    }
  });
});
