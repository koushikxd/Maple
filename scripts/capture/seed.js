const fs = require("node:fs");
const path = require("node:path");

const run = process.argv[2];
const routes = [
  ["GET", "/owners"],
  ["GET", "/owners/1"],
  ["GET", "/owners/6"],
  ["GET", "/vets"],
  ["GET", "/pets/7/visits"],
  ["POST", "/owners"],
  ["POST", "/visits"],
];

const start = new Date("2026-05-27T10:00:00.000Z").getTime();
const total = 1800;

const points = [];
for (let i = 0; i < total; i += 1) {
  const [method, route] = routes[i % routes.length];
  const phase = i < 300 ? "warmup" : i < 1500 ? "steady" : "burst";
  const base =
    route === "/owners"
      ? 120
      : route === "/owners/1"
        ? 190
        : route === "/owners/6"
          ? 175
          : route === "/vets"
            ? 85
            : route === "/pets/7/visits"
              ? 210
              : route === "/visits"
                ? 260
                : 145;
  const bump =
    run === "regression" &&
    (route === "/owners/1" || route === "/pets/7/visits")
      ? 180
      : 0;
  const cold = phase === "warmup" ? 70 : 0;
  const burst = phase === "burst" ? 40 : 0;
  const noise = (i % 11) * 3;
  const value = (base + bump + cold + burst + noise).toFixed(1);
  const status =
    run === "regression" && route === "/visits" && i % 97 === 0 ? "500" : "200";
  points.push(
    JSON.stringify({
      type: "Point",
      metric: "http_req_duration",
      data: {
        time: new Date(start + i * 1000).toISOString(),
        value: Number(value),
        tags: {
          method,
          status,
          name: `${method} ${route}`,
          url: `http://localhost:8080${route}`,
        },
      },
    })
  );
}

points.unshift(
  JSON.stringify({
    type: "Metric",
    metric: "http_req_duration",
    data: {
      type: "trend",
      contains: "default",
      tainted: null,
      thresholds: [],
      submetrics: null,
    },
  })
);

points.unshift(
  JSON.stringify({
    type: "Metric",
    metric: "http_req_failed",
    data: {
      type: "rate",
      contains: "default",
      tainted: null,
      thresholds: [],
      submetrics: null,
    },
  })
);

points.unshift(
  JSON.stringify({
    type: "Metric",
    metric: "http_reqs",
    data: {
      type: "counter",
      contains: "default",
      tainted: null,
      thresholds: [],
      submetrics: null,
    },
  })
);

process.stdout.write(points.join("\n") + "\n");
