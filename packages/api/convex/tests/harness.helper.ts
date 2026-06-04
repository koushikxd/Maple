import type { UserIdentity } from "convex/server";
import { convexTest, type TestConvexForDataModel } from "convex-test";
import { components } from "@/_generated/api";
import type { DataModel, Doc, Id } from "@/_generated/dataModel";
import authSchema from "@/auth/schema";
import schema from "@/schema";

declare global {
  interface ImportMeta {
    glob: (pattern: string) => Record<string, () => Promise<object>>;
  }
}

const modules = import.meta.glob("../**/*.ts");
const authModules = import.meta.glob("../auth/**/*.ts");

export type Test = TestConvexForDataModel<DataModel>;

export type TestUser = {
  user: AuthUser;
  session: AuthSession;
  identity: Partial<UserIdentity>;
  client: Test;
};

type AuthUser = {
  _id: string;
  _creationTime: number;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: number;
  updatedAt: number;
};

type AuthSession = {
  _id: string;
  _creationTime: number;
  expiresAt: number;
  token: string;
  createdAt: number;
  updatedAt: number;
  userId: string;
};

type UserInput = {
  name?: string;
  email?: string;
};

type ProjectInput = {
  name?: string;
  slug?: string;
};

type RunInput = {
  connectionId?: Id<"connections">;
  artifactId?: Id<"artifacts">;
  source?: Doc<"runs">["source"];
  name?: string;
  status?: Doc<"runs">["status"];
  startedAt?: number;
};

type ArtifactInput = {
  connectionId?: Id<"connections">;
  storageId?: Id<"_storage">;
  source?: Doc<"artifacts">["source"];
  name?: string;
  status?: Doc<"artifacts">["status"];
};

type LatencyMetric = Extract<Doc<"metrics">, { kind: "latency" }>;
type ThroughputMetric = Extract<Doc<"metrics">, { kind: "throughput" }>;
type ErrorRateMetric = Extract<Doc<"metrics">, { kind: "errorRate" }>;
type InfraMetric = Extract<Doc<"metrics">, { kind: "infra" }>;

type MetricInput =
  | {
      name?: string;
      kind?: LatencyMetric["kind"];
      labels?: Doc<"metrics">["labels"];
      stats?: LatencyMetric["stats"];
    }
  | {
      name?: string;
      kind: ThroughputMetric["kind"];
      labels?: Doc<"metrics">["labels"];
      stats?: ThroughputMetric["stats"];
    }
  | {
      name?: string;
      kind: ErrorRateMetric["kind"];
      labels?: Doc<"metrics">["labels"];
      stats?: ErrorRateMetric["stats"];
    }
  | {
      name?: string;
      kind: InfraMetric["kind"];
      labels?: Doc<"metrics">["labels"];
      stats?: InfraMetric["stats"];
    };

type SeriesInput = {
  index?: number;
  points?: Doc<"series">["points"];
};

type ConnectionInput = {
  name?: string;
  status?: Doc<"connections">["status"];
  config?: Doc<"connections">["config"];
};

type ExtractInput = {
  kind?: Doc<"extracts">["kind"];
  text?: string;
  lineStart?: number;
  lineEnd?: number;
  path?: string;
  index?: number;
};

type JobInput = {
  runId: Id<"runs">;
  status?: Doc<"jobs">["status"];
  step?: Doc<"jobs">["step"];
};

type ReportInput = {
  runId: Id<"runs">;
  baselineIds?: Id<"runs">[];
  jobId?: Id<"jobs">;
  title?: string;
  status?: Doc<"reports">["status"];
  verdict?: Doc<"reports">["verdict"];
  evidence?: Doc<"reports">["evidence"];
};

type FindingInput = {
  reportId: Id<"reports">;
  runId: Id<"runs">;
  metricId?: Id<"metrics">;
  status?: Doc<"findings">["status"];
  title?: string;
  evidence?: Doc<"findings">["evidence"];
};

type StepInput = {
  jobId: Id<"jobs">;
  order?: number;
  title?: string;
  evidence?: Doc<"steps">["evidence"];
};

export const createTest = () => {
  const t = convexTest({ schema, modules });
  t.registerComponent("auth", authSchema, authModules);

  return t;
};

export const seedUser = async (
  t: ReturnType<typeof createTest>,
  input: UserInput = {}
): Promise<TestUser> => {
  const now = Date.now();
  const user = (await t.mutation(components.auth.adapter.create, {
    input: {
      model: "user",
      data: {
        name: input.name ?? "Owner",
        email: input.email ?? "owner@example.test",
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    },
  })) as AuthUser;
  const session = (await t.mutation(components.auth.adapter.create, {
    input: {
      model: "session",
      data: {
        expiresAt: now + 60_000,
        token: `${user._id}-token`,
        createdAt: now,
        updatedAt: now,
        userId: user._id,
      },
    },
  })) as AuthSession;
  const identity = {
    issuer: "better-auth",
    subject: user._id,
    sessionId: session._id,
    tokenIdentifier: `better-auth|${user._id}`,
    email: user.email,
  } satisfies Partial<UserIdentity>;

  return {
    user,
    session,
    identity,
    client: t.withIdentity(identity),
  };
};

export const seedProject = async (
  t: Test,
  userId: string,
  input: ProjectInput = {}
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("projects", {
        userId,
        name: input.name ?? "Owned",
        slug: input.slug ?? "owned",
        updatedAt: Date.now(),
      })
  );

export const seedRun = async (
  t: Test,
  projectId: Id<"projects">,
  input: RunInput = {}
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("runs", {
        projectId,
        ...(input.connectionId === undefined
          ? {}
          : { connectionId: input.connectionId }),
        ...(input.artifactId === undefined
          ? {}
          : { artifactId: input.artifactId }),
        source: input.source ?? "k6",
        name: input.name ?? "Candidate",
        status: input.status ?? "ready",
        startedAt: input.startedAt ?? 10,
        endedAt: (input.startedAt ?? 10) + 10,
        summary: {
          durationMs: 10,
          requestCount: 100,
          errorRate: 0,
        },
        updatedAt: Date.now(),
      })
  );

export const seedArtifact = async (
  t: Test,
  projectId: Id<"projects">,
  input: ArtifactInput = {}
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("artifacts", {
        projectId,
        ...(input.connectionId === undefined
          ? {}
          : { connectionId: input.connectionId }),
        storageId: input.storageId ?? ("10000_storage" as Id<"_storage">),
        source: input.source ?? "k6",
        kind: "upload",
        name: input.name ?? "quickpizza.jsonl",
        contentType: "application/jsonl",
        checksum: "sha256:test",
        size: 4096,
        status: input.status ?? "ready",
      })
  );

export const seedMetric = async (
  t: Test,
  projectId: Id<"projects">,
  runId: Id<"runs">,
  input: MetricInput = {}
) =>
  await t.run(async (ctx) => {
    const base = {
      projectId,
      runId,
      name: input.name ?? "http_req_duration",
      labels: input.labels ?? {},
    };

    if (input.kind === "throughput") {
      return await ctx.db.insert("metrics", {
        ...base,
        kind: "throughput",
        unit: "req/s",
        stats: input.stats ?? {
          count: 5,
          rate: 1.25,
        },
      });
    }

    if (input.kind === "errorRate") {
      return await ctx.db.insert("metrics", {
        ...base,
        kind: "errorRate",
        unit: "ratio",
        stats: input.stats ?? {
          count: 5,
          rate: 0.2,
        },
      });
    }

    if (input.kind === "infra") {
      return await ctx.db.insert("metrics", {
        ...base,
        kind: "infra",
        unit: "percent",
        stats: input.stats ?? {
          count: 5,
          mean: 82,
          max: 91,
        },
      });
    }

    return await ctx.db.insert("metrics", {
      ...base,
      kind: "latency",
      unit: "ms",
      stats: input.stats ?? {
        count: 5,
        p50: 141.2,
        p95: 573.22,
        p99: 603.68,
        mean: 283.3,
      },
    });
  });

export const seedSeries = async (
  t: Test,
  projectId: Id<"projects">,
  runId: Id<"runs">,
  metricId: Id<"metrics">,
  input: SeriesInput = {}
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("series", {
        projectId,
        runId,
        metricId,
        index: input.index ?? 0,
        points: input.points ?? [
          { t: 1, v: 100 },
          { t: 2, v: 200 },
        ],
      })
  );

export const seedExtract = async (
  t: Test,
  projectId: Id<"projects">,
  artifactId: Id<"artifacts">,
  input: ExtractInput = {}
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("extracts", {
        projectId,
        artifactId,
        kind: input.kind ?? "log",
        text: input.text ?? "owners endpoint latency shifted",
        ...(input.lineStart === undefined
          ? {}
          : { lineStart: input.lineStart }),
        ...(input.lineEnd === undefined ? {} : { lineEnd: input.lineEnd }),
        ...(input.path === undefined ? {} : { path: input.path }),
        index: input.index ?? 0,
      })
  );

export const seedJob = async (
  t: Test,
  projectId: Id<"projects">,
  input: JobInput
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("jobs", {
        projectId,
        runId: input.runId,
        kind: "report",
        status: input.status ?? "done",
        ...(input.step === undefined ? {} : { step: input.step }),
        updatedAt: Date.now(),
      })
  );

export const seedReport = async (
  t: Test,
  projectId: Id<"projects">,
  input: ReportInput
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("reports", {
        projectId,
        runId: input.runId,
        baselineIds: input.baselineIds ?? [],
        ...(input.jobId === undefined ? {} : { jobId: input.jobId }),
        status: input.status ?? "ready",
        ...(input.verdict === undefined ? {} : { verdict: input.verdict }),
        title: input.title ?? "Owners latency regression",
        summary: {
          headline: "p95 regressed on owners",
          body: "Candidate p95 exceeded the baseline.",
        },
        evidence: input.evidence ?? [],
        updatedAt: Date.now(),
      })
  );

export const seedFinding = async (
  t: Test,
  projectId: Id<"projects">,
  input: FindingInput
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("findings", {
        projectId,
        reportId: input.reportId,
        runId: input.runId,
        ...(input.metricId === undefined ? {} : { metricId: input.metricId }),
        type: "regression",
        severity: "high",
        status: input.status ?? "open",
        title: input.title ?? "p95 latency regression",
        summary: "The owners endpoint crossed the regression gate.",
        evidence: input.evidence ?? [],
        recommendation: {
          title: "Inspect owners query",
          body: "The latency shift localizes to the owners endpoint.",
        },
        updatedAt: Date.now(),
      })
  );

export const seedStep = async (
  t: Test,
  projectId: Id<"projects">,
  input: StepInput
) =>
  await t.run(
    async (ctx) =>
      await ctx.db.insert("steps", {
        projectId,
        jobId: input.jobId,
        agent: "detector",
        kind: "tool",
        status: "succeeded",
        title: input.title ?? "Checked metric window",
        summary: "Checked stored evidence.",
        evidence: input.evidence ?? [],
        order: input.order ?? 0,
      })
  );

export const seedConnection = async (
  t: Test,
  projectId: Id<"projects">,
  input: ConnectionInput = {}
) => {
  const config =
    input.config ??
    ({
      kind: "prometheus",
      endpoint: "https://metrics.example.test",
    } as const);

  return await t.run(
    async (ctx) =>
      await ctx.db.insert("connections", {
        projectId,
        kind: config.kind,
        name: input.name ?? "Prometheus",
        status: input.status ?? "active",
        config,
        updatedAt: Date.now(),
      })
  );
};

export const getDoc = async <T extends keyof DataModel & string>(
  t: Test,
  id: Id<T>
) => await t.run(async (ctx) => await ctx.db.get(id));
