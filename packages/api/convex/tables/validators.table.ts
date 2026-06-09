import { v } from "convex/values";

export const connectionKind = v.union(
  v.literal("upload"),
  v.literal("prometheus"),
  v.literal("otlp")
);

export const secretKind = v.union(v.literal("prometheus"), v.literal("otlp"));

export const runSource = v.union(
  v.literal("k6"),
  v.literal("jmeter"),
  v.literal("gatling"),
  v.literal("prometheus"),
  v.literal("otlp")
);

export const metricKind = v.union(
  v.literal("latency"),
  v.literal("throughput"),
  v.literal("errorRate"),
  v.literal("infra")
);

export const jobStatus = v.union(
  v.literal("queued"),
  v.literal("running"),
  v.literal("done"),
  v.literal("failed")
);

export const jobKind = v.union(v.literal("report"));

export const connectionStatus = v.union(
  v.literal("active"),
  v.literal("disabled"),
  v.literal("error")
);

export const artifactKind = v.union(v.literal("upload"), v.literal("snapshot"));

export const artifactStatus = v.union(
  v.literal("ready"),
  v.literal("failed"),
  v.literal("deleted")
);

export const extractKind = v.union(
  v.literal("text"),
  v.literal("json"),
  v.literal("log")
);

export const runStatus = v.union(
  v.literal("processing"),
  v.literal("ready"),
  v.literal("failed")
);

export const reportStatus = v.union(
  v.literal("generating"),
  v.literal("ready"),
  v.literal("failed")
);

export const findingType = v.union(
  v.literal("regression"),
  v.literal("anomaly"),
  v.literal("correlation"),
  v.literal("warning"),
  v.literal("baseline"),
  v.literal("ingest")
);

export const findingStatus = v.union(
  v.literal("open"),
  v.literal("acknowledged"),
  v.literal("resolved")
);

export const verdict = v.union(
  v.literal("passed"),
  v.literal("failed"),
  v.literal("inconclusive")
);

export const severity = v.union(
  v.literal("low"),
  v.literal("medium"),
  v.literal("high"),
  v.literal("critical")
);

export const jobStep = v.union(
  v.literal("detect"),
  v.literal("correlate"),
  v.literal("review"),
  v.literal("write")
);

export const stepAgent = v.union(
  v.literal("lead"),
  v.literal("detector"),
  v.literal("correlator"),
  v.literal("skeptic")
);

export const stepKind = v.union(
  v.literal("stage"),
  v.literal("tool"),
  v.literal("claim"),
  v.literal("challenge"),
  v.literal("note")
);

export const stepStatus = v.union(
  v.literal("started"),
  v.literal("succeeded"),
  v.literal("failed")
);

export const error = v.object({
  code: v.string(),
  message: v.string(),
  detail: v.optional(v.string()),
});

export const labels = v.object({
  endpoint: v.optional(v.string()),
  method: v.optional(v.string()),
  service: v.optional(v.string()),
  host: v.optional(v.string()),
  extra: v.optional(v.record(v.string(), v.string())),
});

export const latencyStats = v.object({
  count: v.number(),
  p50: v.optional(v.number()),
  p95: v.optional(v.number()),
  p99: v.optional(v.number()),
  mean: v.optional(v.number()),
});

export const throughputStats = v.object({
  count: v.number(),
  rate: v.number(),
});

export const errorStats = v.object({
  count: v.number(),
  rate: v.number(),
});

export const infraStats = v.object({
  count: v.number(),
  mean: v.number(),
  max: v.optional(v.number()),
});

export const runSummary = v.object({
  durationMs: v.number(),
  requestCount: v.number(),
  errorRate: v.number(),
  p95: v.optional(v.number()),
});

export const reportSummary = v.object({
  headline: v.string(),
  body: v.string(),
});

export const recommendation = v.object({
  title: v.string(),
  body: v.string(),
});

export const point = v.object({
  t: v.number(),
  v: v.number(),
});

export const highlight = v.union(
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

export const evidence = v.union(
  v.object({
    kind: v.literal("connection"),
    id: v.id("connections"),
    label: v.string(),
    highlight: v.optional(highlight),
  }),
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

export const findingAnalysis = v.object({
  meaning: v.string(),
  next: v.string(),
  caveat: v.optional(v.string()),
  citations: v.array(evidence),
  generatedAt: v.number(),
});

export const connectionConfig = v.union(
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
