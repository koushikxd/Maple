import { defineTable } from "convex/server";
import { v } from "convex/values";

const connectionKind = v.union(
  v.literal("upload"),
  v.literal("prometheus"),
  v.literal("otlp")
);

const secretKind = v.union(v.literal("prometheus"), v.literal("otlp"));

const runSource = v.union(
  v.literal("k6"),
  v.literal("jmeter"),
  v.literal("gatling"),
  v.literal("prometheus"),
  v.literal("otlp")
);

const jobStatus = v.union(
  v.literal("queued"),
  v.literal("running"),
  v.literal("done"),
  v.literal("failed")
);

const connectionStatus = v.union(
  v.literal("active"),
  v.literal("disabled"),
  v.literal("error")
);

const artifactKind = v.union(v.literal("upload"), v.literal("snapshot"));

const artifactStatus = v.union(
  v.literal("ready"),
  v.literal("failed"),
  v.literal("deleted")
);

const extractKind = v.union(
  v.literal("text"),
  v.literal("json"),
  v.literal("log")
);

const runStatus = v.union(
  v.literal("processing"),
  v.literal("ready"),
  v.literal("failed")
);

const reportStatus = v.union(
  v.literal("generating"),
  v.literal("ready"),
  v.literal("failed")
);

const findingType = v.union(
  v.literal("regression"),
  v.literal("anomaly"),
  v.literal("correlation"),
  v.literal("warning"),
  v.literal("baseline"),
  v.literal("ingest")
);

const findingStatus = v.union(
  v.literal("open"),
  v.literal("acknowledged"),
  v.literal("resolved")
);

const verdict = v.union(
  v.literal("passed"),
  v.literal("failed"),
  v.literal("inconclusive")
);

const severity = v.union(
  v.literal("low"),
  v.literal("medium"),
  v.literal("high"),
  v.literal("critical")
);

const jobStep = v.union(
  v.literal("detect"),
  v.literal("correlate"),
  v.literal("review"),
  v.literal("write")
);

const stepAgent = v.union(
  v.literal("lead"),
  v.literal("detector"),
  v.literal("correlator"),
  v.literal("skeptic")
);

const stepKind = v.union(
  v.literal("stage"),
  v.literal("tool"),
  v.literal("claim"),
  v.literal("challenge"),
  v.literal("note")
);

const stepStatus = v.union(
  v.literal("started"),
  v.literal("succeeded"),
  v.literal("failed")
);

const error = v.object({
  code: v.string(),
  message: v.string(),
  detail: v.optional(v.string()),
});

const labels = v.object({
  endpoint: v.optional(v.string()),
  method: v.optional(v.string()),
  service: v.optional(v.string()),
  host: v.optional(v.string()),
  extra: v.optional(v.record(v.string(), v.string())),
});

const latencyStats = v.object({
  count: v.number(),
  p50: v.optional(v.number()),
  p95: v.optional(v.number()),
  p99: v.optional(v.number()),
  mean: v.optional(v.number()),
});

const throughputStats = v.object({
  count: v.number(),
  rate: v.number(),
});

const errorStats = v.object({
  count: v.number(),
  rate: v.number(),
});

const infraStats = v.object({
  count: v.number(),
  mean: v.number(),
  max: v.optional(v.number()),
});

const runSummary = v.object({
  durationMs: v.number(),
  requestCount: v.number(),
  errorRate: v.number(),
  p95: v.optional(v.number()),
});

const reportSummary = v.object({
  headline: v.string(),
  body: v.string(),
});

const recommendation = v.object({
  title: v.string(),
  body: v.string(),
});

const point = v.object({
  t: v.number(),
  v: v.number(),
});

const highlight = v.union(
  v.object({
    kind: v.literal("line"),
    start: v.number(),
    end: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("time"),
    start: v.number(),
    end: v.number(),
  }),
  v.object({
    kind: v.literal("path"),
    path: v.string(),
  }),
  v.object({
    kind: v.literal("text"),
    start: v.number(),
    end: v.number(),
  })
);

const evidence = v.union(
  v.object({
    kind: v.literal("metric"),
    id: v.id("metrics"),
    label: v.string(),
    highlight: v.optional(highlight),
  }),
  v.object({
    kind: v.literal("artifact"),
    id: v.id("artifacts"),
    label: v.string(),
    highlight: v.optional(highlight),
  }),
  v.object({
    kind: v.literal("extract"),
    id: v.id("extracts"),
    label: v.string(),
    highlight: v.optional(highlight),
  }),
  v.object({
    kind: v.literal("step"),
    id: v.id("steps"),
    label: v.string(),
    highlight: v.optional(highlight),
  }),
  v.object({
    kind: v.literal("run"),
    id: v.id("runs"),
    label: v.string(),
    highlight: v.optional(highlight),
  }),
  v.object({
    kind: v.literal("report"),
    id: v.id("reports"),
    label: v.string(),
    highlight: v.optional(highlight),
  })
);

const connectionConfig = v.union(
  v.object({
    kind: v.literal("upload"),
  }),
  v.object({
    kind: v.literal("prometheus"),
    endpoint: v.string(),
  }),
  v.object({
    kind: v.literal("otlp"),
    endpoint: v.string(),
  })
);

export const tables = {
  users: defineTable({
    authId: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_authId", ["authId"])
    .index("by_email", ["email"]),
  projects: defineTable({
    userId: v.id("users"),
    name: v.string(),
    slug: v.string(),
    archivedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_slug", ["userId", "slug"]),
  connections: defineTable({
    projectId: v.id("projects"),
    kind: connectionKind,
    name: v.string(),
    status: connectionStatus,
    config: connectionConfig,
    checkedAt: v.optional(v.number()),
    error: v.optional(error),
    updatedAt: v.number(),
  }).index("by_projectId", ["projectId"]),
  secrets: defineTable(
    v.union(
      v.object({
        projectId: v.id("projects"),
        connectionId: v.id("connections"),
        kind: secretKind,
        method: v.literal("bearer"),
        token: v.string(),
        fingerprint: v.optional(v.string()),
        updatedAt: v.number(),
      }),
      v.object({
        projectId: v.id("projects"),
        connectionId: v.id("connections"),
        kind: secretKind,
        method: v.literal("basic"),
        username: v.string(),
        password: v.string(),
        fingerprint: v.optional(v.string()),
        updatedAt: v.number(),
      }),
      v.object({
        projectId: v.id("projects"),
        connectionId: v.id("connections"),
        kind: secretKind,
        method: v.literal("header"),
        headerName: v.string(),
        headerValue: v.string(),
        fingerprint: v.optional(v.string()),
        updatedAt: v.number(),
      })
    )
  )
    .index("by_connectionId", ["connectionId"])
    .index("by_projectId", ["projectId"]),
  artifacts: defineTable({
    projectId: v.id("projects"),
    connectionId: v.optional(v.id("connections")),
    storageId: v.id("_storage"),
    source: runSource,
    kind: artifactKind,
    name: v.string(),
    contentType: v.string(),
    checksum: v.string(),
    size: v.number(),
    status: artifactStatus,
    error: v.optional(error),
    deletedAt: v.optional(v.number()),
  })
    .index("by_projectId", ["projectId"])
    .index("by_storageId", ["storageId"]),
  extracts: defineTable({
    projectId: v.id("projects"),
    artifactId: v.id("artifacts"),
    kind: extractKind,
    text: v.string(),
    lineStart: v.optional(v.number()),
    lineEnd: v.optional(v.number()),
    path: v.optional(v.string()),
    index: v.number(),
  })
    .index("by_artifactId_index", ["artifactId", "index"])
    .index("by_projectId", ["projectId"])
    .searchIndex("search_text", {
      searchField: "text",
      filterFields: ["projectId", "artifactId", "kind"],
    }),
  runs: defineTable({
    projectId: v.id("projects"),
    connectionId: v.optional(v.id("connections")),
    artifactId: v.optional(v.id("artifacts")),
    source: runSource,
    name: v.string(),
    status: runStatus,
    startedAt: v.number(),
    endedAt: v.number(),
    summary: runSummary,
    error: v.optional(error),
    updatedAt: v.number(),
  }).index("by_projectId_startedAt", ["projectId", "startedAt"]),
  metrics: defineTable(
    v.union(
      v.object({
        projectId: v.id("projects"),
        runId: v.id("runs"),
        name: v.string(),
        kind: v.literal("latency"),
        unit: v.literal("ms"),
        labels,
        stats: latencyStats,
      }),
      v.object({
        projectId: v.id("projects"),
        runId: v.id("runs"),
        name: v.string(),
        kind: v.literal("throughput"),
        unit: v.literal("req/s"),
        labels,
        stats: throughputStats,
      }),
      v.object({
        projectId: v.id("projects"),
        runId: v.id("runs"),
        name: v.string(),
        kind: v.literal("errorRate"),
        unit: v.literal("ratio"),
        labels,
        stats: errorStats,
      }),
      v.object({
        projectId: v.id("projects"),
        runId: v.id("runs"),
        name: v.string(),
        kind: v.literal("infra"),
        unit: v.union(
          v.literal("percent"),
          v.literal("bytes"),
          v.literal("count")
        ),
        labels,
        stats: infraStats,
      })
    )
  ).index("by_runId_kind", ["runId", "kind"]),
  series: defineTable({
    projectId: v.id("projects"),
    runId: v.id("runs"),
    metricId: v.id("metrics"),
    index: v.number(),
    points: v.array(point),
  })
    .index("by_metricId_index", ["metricId", "index"])
    .index("by_runId", ["runId"]),
  jobs: defineTable({
    projectId: v.id("projects"),
    runId: v.id("runs"),
    kind: v.literal("report"),
    status: jobStatus,
    step: v.optional(jobStep),
    error: v.optional(error),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_projectId", ["projectId"]),
  reports: defineTable({
    projectId: v.id("projects"),
    runId: v.id("runs"),
    baselineIds: v.array(v.id("runs")),
    jobId: v.optional(v.id("jobs")),
    status: reportStatus,
    verdict: v.optional(verdict),
    title: v.string(),
    summary: v.optional(reportSummary),
    evidence: v.array(evidence),
    recommendation: v.optional(recommendation),
    error: v.optional(error),
    updatedAt: v.number(),
  })
    .index("by_projectId", ["projectId"])
    .index("by_projectId_status", ["projectId", "status"])
    .index("by_runId", ["runId"]),
  findings: defineTable({
    projectId: v.id("projects"),
    reportId: v.id("reports"),
    runId: v.id("runs"),
    metricId: v.optional(v.id("metrics")),
    type: findingType,
    severity,
    status: findingStatus,
    title: v.string(),
    summary: v.string(),
    evidence: v.array(evidence),
    recommendation: v.optional(recommendation),
    updatedAt: v.number(),
  })
    .index("by_projectId_status_updatedAt", [
      "projectId",
      "status",
      "updatedAt",
    ])
    .index("by_reportId", ["reportId"])
    .index("by_runId", ["runId"]),
  steps: defineTable({
    projectId: v.id("projects"),
    jobId: v.id("jobs"),
    agent: v.optional(stepAgent),
    kind: stepKind,
    status: stepStatus,
    title: v.string(),
    summary: v.optional(v.string()),
    evidence: v.array(evidence),
    order: v.number(),
  }).index("by_jobId_order", ["jobId", "order"]),
} as const;
