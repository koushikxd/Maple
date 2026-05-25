export const k6Quickpizza = {
  run: {
    source: "k6",
    name: "quickpizza.jsonl",
    startedAt: 1_779_876_000_000,
    endedAt: 1_779_876_004_000,
    summary: {
      durationMs: 4000,
      requestCount: 5,
      errorRate: 0.2,
      p95: 573.219_999_999_999_9,
    },
  },
  metrics: [
    {
      name: "http_req_duration",
      kind: "latency",
      unit: "ms",
      labels: {},
      stats: {
        count: 5,
        p50: 141.2,
        p95: 573.219_999_999_999_9,
        p99: 603.684,
        mean: 283.3,
      },
    },
    {
      name: "http_reqs",
      kind: "throughput",
      unit: "req/s",
      labels: {},
      stats: {
        count: 5,
        rate: 1.25,
      },
    },
    {
      name: "http_req_failed",
      kind: "errorRate",
      unit: "ratio",
      labels: {},
      stats: {
        count: 5,
        rate: 0.2,
      },
    },
  ],
  series: [
    {
      metricIndex: 0,
      index: 0,
      points: [
        {
          t: 1_779_876_000_000,
          v: 118.4,
        },
        {
          t: 1_779_876_001_000,
          v: 124.7,
        },
        {
          t: 1_779_876_002_000,
          v: 141.2,
        },
        {
          t: 1_779_876_003_000,
          v: 420.9,
        },
        {
          t: 1_779_876_004_000,
          v: 611.3,
        },
      ],
    },
    {
      metricIndex: 1,
      index: 0,
      points: [
        {
          t: 1_779_876_000_000,
          v: 1.0,
        },
        {
          t: 1_779_876_001_000,
          v: 1.0,
        },
        {
          t: 1_779_876_002_000,
          v: 1.0,
        },
        {
          t: 1_779_876_003_000,
          v: 1.0,
        },
        {
          t: 1_779_876_004_000,
          v: 1.0,
        },
      ],
    },
    {
      metricIndex: 2,
      index: 0,
      points: [
        {
          t: 1_779_876_000_000,
          v: 0.0,
        },
        {
          t: 1_779_876_001_000,
          v: 0.0,
        },
        {
          t: 1_779_876_002_000,
          v: 0.0,
        },
        {
          t: 1_779_876_003_000,
          v: 0.0,
        },
        {
          t: 1_779_876_004_000,
          v: 1.0,
        },
      ],
    },
  ],
  extracts: [
    {
      kind: "json",
      text: "k6 metric `http_req_duration` type `trend` contains `time`",
      lineStart: 1,
      lineEnd: 1,
      path: "http_req_duration",
      index: 0,
    },
    {
      kind: "log",
      text: "k6 failed request `POST /api/pizza` status `500` latency `611.3` ms",
      lineStart: 6,
      lineEnd: 6,
      path: "http_req_duration",
      index: 1,
    },
    {
      kind: "json",
      text: "k6 metric `http_req_failed` type `rate` contains `default`",
      lineStart: 7,
      lineEnd: 7,
      path: "http_req_failed",
      index: 2,
    },
    {
      kind: "json",
      text: "k6 metric `http_reqs` type `counter` contains `default`",
      lineStart: 10,
      lineEnd: 10,
      path: "http_reqs",
      index: 3,
    },
  ],
} as const;

export const prometheusQueryRange = {
  run: {
    source: "prometheus",
    name: "query-range.json",
    startedAt: 1_779_876_000_000,
    endedAt: 1_779_876_045_000,
    summary: {
      durationMs: 45_000,
      requestCount: 0,
      errorRate: 0.0,
    },
  },
  metrics: [
    {
      name: "process_cpu_seconds_total",
      kind: "infra",
      unit: "percent",
      labels: {
        service: "petclinic",
        host: "localhost:8080",
      },
      stats: {
        count: 4,
        mean: 16.0,
        max: 22.7,
      },
    },
    {
      name: "jvm_memory_used_bytes",
      kind: "infra",
      unit: "bytes",
      labels: {
        service: "petclinic",
        host: "localhost:8080",
        extra: {
          area: "heap",
        },
      },
      stats: {
        count: 4,
        mean: 77_725_696.0,
        max: 84_934_656.0,
      },
    },
  ],
  series: [
    {
      metricIndex: 0,
      index: 0,
      points: [
        {
          t: 1_779_876_000_000,
          v: 12.4,
        },
        {
          t: 1_779_876_015_000,
          v: 13.1,
        },
        {
          t: 1_779_876_030_000,
          v: 15.8,
        },
        {
          t: 1_779_876_045_000,
          v: 22.7,
        },
      ],
    },
    {
      metricIndex: 1,
      index: 0,
      points: [
        {
          t: 1_779_876_000_000,
          v: 73_400_320.0,
        },
        {
          t: 1_779_876_015_000,
          v: 74_448_896.0,
        },
        {
          t: 1_779_876_030_000,
          v: 78_118_912.0,
        },
        {
          t: 1_779_876_045_000,
          v: 84_934_656.0,
        },
      ],
    },
  ],
  extracts: [
    {
      kind: "json",
      text: 'prometheus metric `process_cpu_seconds_total` labels {"__name__": "process_cpu_seconds_total", "instance": "localhost:8080", "job": "petclinic"} points 4',
      path: "process_cpu_seconds_total",
      index: 0,
    },
    {
      kind: "json",
      text: 'prometheus metric `jvm_memory_used_bytes` labels {"__name__": "jvm_memory_used_bytes", "area": "heap", "instance": "localhost:8080", "job": "petclinic"} points 4',
      path: "jvm_memory_used_bytes",
      index: 1,
    },
  ],
} as const;
