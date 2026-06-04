import { type Infer, v } from "convex/values";
import { err, fromPromise, fromThrowable, ok, type Result } from "neverthrow";
import type { Id } from "@/_generated/dataModel";
import type { QueryCtx } from "@/_generated/server";
import { getStoredSecret } from "@/model/secrets.model";
import type {
  SecretCredential,
  StoredSecret,
} from "@/secret/validators.secret";
import { evidence } from "@/tables/validators.table";

const MAX_PROMETHEUS_RANGE_MS = 60 * 60 * 1000;
const DEFAULT_PROMETHEUS_RANGE_MS = 5 * 60 * 1000;
const PROMETHEUS_STEP_SECONDS = 15;
const PROMETHEUS_TIMEOUT_MS = 5000;
const MAX_PROMETHEUS_BYTES = 256 * 1024;
const MAX_PROMETHEUS_SERIES = 10;
const MAX_PROMETHEUS_POINTS =
  MAX_PROMETHEUS_RANGE_MS / (PROMETHEUS_STEP_SECONDS * 1000) + 1;
const PROMETHEUS_ALLOWED_HOSTS_ENV = "CRUIZE_PROMETHEUS_ALLOWED_HOSTS";
const TRAILING_SLASH = /\/$/;

export const prometheusResultView = v.object({
  provider: v.literal("prometheus"),
  status: v.union(
    v.literal("ready"),
    v.literal("unsupported"),
    v.literal("error")
  ),
  reason: v.string(),
  evidence: v.array(evidence),
});

export type PrometheusResult = Infer<typeof prometheusResultView>;

export type PrometheusQuery = {
  projectId: Id<"projects">;
  connectionId?: Id<"connections">;
  query: string;
  start?: number;
  end?: number;
};

export type PrometheusReady = {
  connectionId: Id<"connections">;
  endpoint: string;
  secret: StoredSecret | null;
};

export type PrometheusPrepare = Result<PrometheusReady, PrometheusResult>;

type EvidenceRef = Infer<typeof evidence>;

type PrometheusValue = [number, string];

type PrometheusSeries = {
  metric: Record<string, string>;
  values: PrometheusValue[];
};

type PrometheusResponse = {
  status: "success";
  data: {
    resultType: "matrix";
    result: PrometheusSeries[];
  };
};

export const preparePrometheus = async (
  ctx: QueryCtx,
  args: PrometheusQuery
): Promise<PrometheusPrepare> => {
  const connection =
    args.connectionId === undefined
      ? await ctx.db
          .query("connections")
          .withIndex("by_projectId", (q) => q.eq("projectId", args.projectId))
          .take(20)
          .then(
            (connections) =>
              connections.find(
                (item) => item.kind === "prometheus" && item.status === "active"
              ) ?? null
          )
      : await ctx.db.get(args.connectionId);

  if (
    !connection ||
    connection.projectId !== args.projectId ||
    connection.kind !== "prometheus" ||
    connection.status !== "active" ||
    connection.config.kind !== "prometheus"
  ) {
    return err(prometheusError("Prometheus connection not found."));
  }

  return ok({
    connectionId: connection._id,
    endpoint: connection.config.endpoint,
    secret: await getStoredSecret(ctx, connection._id),
  });
};

export const queryPrometheus = async (
  args: PrometheusQuery,
  ready: PrometheusReady,
  credential: SecretCredential | null
): Promise<PrometheusResult> => {
  const window = getPrometheusWindow(args);

  if (window.isErr()) {
    return window.error;
  }

  const url = getPrometheusUrl(ready.endpoint, args.query, window.value);

  if (url.isErr()) {
    return url.error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROMETHEUS_TIMEOUT_MS);
  const request = startPrometheusFetch(url.value, {
    headers: getPrometheusHeaders(credential),
    redirect: "manual",
    signal: controller.signal,
  });

  if (request.isErr()) {
    clearTimeout(timeout);

    return request.error;
  }

  const response = await fromPromise(Promise.resolve(request.value), () =>
    prometheusError("Prometheus request failed.")
  );
  clearTimeout(timeout);

  if (response.isErr()) {
    return response.error;
  }

  if (!response.value.ok) {
    return prometheusError("Prometheus request failed.");
  }

  const text = await readBoundedResponse(response.value);

  if (text.isErr()) {
    return text.error;
  }

  const parsed = parsePrometheusResponse(text.value);

  if (parsed.isErr()) {
    return parsed.error;
  }

  return {
    provider: "prometheus",
    status: "ready",
    reason: `Fetched ${parsed.value.length} Prometheus series.`,
    evidence: parsed.value.map((series) =>
      prometheusEvidence(ready.connectionId, series, window.value)
    ),
  };
};

const prometheusError = (reason: string): PrometheusResult => ({
  provider: "prometheus",
  status: "error",
  reason,
  evidence: [],
});

const getPrometheusWindow = (
  args: PrometheusQuery
): Result<{ start: number; end: number }, PrometheusResult> => {
  const now = Date.now();
  const end = args.end ?? now;
  const start = args.start ?? end - DEFAULT_PROMETHEUS_RANGE_MS;

  if (
    !(Number.isFinite(start) && Number.isFinite(end)) ||
    start >= end ||
    end - start > MAX_PROMETHEUS_RANGE_MS
  ) {
    return err(prometheusError("Prometheus query window is invalid."));
  }

  return ok({ start, end });
};

const getPrometheusUrl = (
  endpoint: string,
  query: string,
  window: { start: number; end: number }
): Result<string, PrometheusResult> => {
  const parsed = parsePrometheusUrl(endpoint);

  if (parsed.isErr()) {
    return err(parsed.error);
  }

  const url = parsed.value;

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.hostname.length === 0 ||
    url.username.length > 0 ||
    url.password.length > 0
  ) {
    return err(prometheusError("Prometheus endpoint is invalid."));
  }

  const allowedHosts = getPrometheusAllowedHosts();

  if (allowedHosts.isErr()) {
    return err(allowedHosts.error);
  }

  if (!allowedHosts.value.has(url.hostname.toLocaleLowerCase())) {
    return err(prometheusError("Prometheus endpoint is not allowed."));
  }

  url.pathname = `${url.pathname.replace(TRAILING_SLASH, "")}/api/v1/query_range`;
  url.search = "";
  url.hash = "";
  url.searchParams.set("query", query);
  url.searchParams.set("start", String(Math.floor(window.start / 1000)));
  url.searchParams.set("end", String(Math.floor(window.end / 1000)));
  url.searchParams.set("step", `${PROMETHEUS_STEP_SECONDS}s`);

  return ok(url.toString());
};

const parsePrometheusUrl = fromThrowable(
  (endpoint: string) => new URL(endpoint),
  () => prometheusError("Prometheus endpoint is invalid.")
);

const getPrometheusAllowedHosts = (): Result<Set<string>, PrometheusResult> => {
  const hosts = process.env[PROMETHEUS_ALLOWED_HOSTS_ENV]
    ?.split(",")
    .map((host) => host.trim().toLocaleLowerCase())
    .filter((host) => host.length > 0);

  if (!hosts || hosts.length === 0) {
    return err(prometheusError("Prometheus endpoint is not allowed."));
  }

  return ok(new Set(hosts));
};

const getPrometheusHeaders = (credential: SecretCredential | null) => {
  if (!credential) {
    return {};
  }

  if (credential.method === "bearer") {
    return {
      authorization: `Bearer ${credential.token}`,
    };
  }

  if (credential.method === "basic") {
    return {
      authorization: `Basic ${btoa(`${credential.username}:${credential.password}`)}`,
    };
  }

  return {
    [credential.headerName]: credential.headerValue,
  };
};

const startPrometheusFetch = fromThrowable(
  (url: string, init: RequestInit) => fetch(url, init),
  () => prometheusError("Prometheus request failed.")
);

const readBoundedResponse = async (
  response: Response
): Promise<Result<string, PrometheusResult>> => {
  const text = await fromPromise(response.text(), () =>
    prometheusError("Prometheus response is invalid.")
  );

  if (text.isErr()) {
    return err(text.error);
  }

  if (text.value.length > MAX_PROMETHEUS_BYTES) {
    return err(prometheusError("Prometheus response is too large."));
  }

  return ok(text.value);
};

const parsePrometheusResponse = (
  text: string
): Result<PrometheusSeries[], PrometheusResult> => {
  const parsed = parsePrometheusJson(text);

  if (parsed.isErr()) {
    return err(parsed.error);
  }

  if (!isPrometheusResponse(parsed.value)) {
    return err(prometheusError("Prometheus response is invalid."));
  }

  const result = parsed.value.data.result.slice(0, MAX_PROMETHEUS_SERIES);

  if (result.some((series) => series.values.length > MAX_PROMETHEUS_POINTS)) {
    return err(prometheusError("Prometheus response is too large."));
  }

  return ok(result);
};

const parsePrometheusJson = fromThrowable(
  (text: string) => JSON.parse(text) as unknown,
  () => prometheusError("Prometheus response is invalid.")
);

const isPrometheusResponse = (value: unknown): value is PrometheusResponse => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as {
    status?: unknown;
    data?: {
      resultType?: unknown;
      result?: unknown;
    };
  };

  return (
    record.status === "success" &&
    record.data?.resultType === "matrix" &&
    Array.isArray(record.data.result) &&
    record.data.result.every(isPrometheusSeries)
  );
};

const isPrometheusSeries = (value: unknown): value is PrometheusSeries => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as {
    metric?: unknown;
    values?: unknown;
  };

  return (
    isStringRecord(record.metric) &&
    Array.isArray(record.values) &&
    record.values.every(isPrometheusValue)
  );
};

const isPrometheusValue = (value: unknown): value is PrometheusValue =>
  Array.isArray(value) &&
  value.length === 2 &&
  typeof value[0] === "number" &&
  typeof value[1] === "string" &&
  Number.isFinite(Number(value[1]));

const isStringRecord = (value: unknown): value is Record<string, string> =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.values(value).every((item) => typeof item === "string");

const prometheusEvidence = (
  connectionId: Id<"connections">,
  series: PrometheusSeries,
  window: { start: number; end: number }
): EvidenceRef => ({
  kind: "connection",
  id: connectionId,
  label: prometheusSeriesLabel(series),
  highlight: {
    kind: "time",
    start: window.start,
    end: window.end,
  },
});

const prometheusSeriesLabel = (series: PrometheusSeries) => {
  const name = series.metric.__name__ ?? "prometheus_series";
  const labels = Object.entries(series.metric)
    .filter(([key]) => key !== "__name__")
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");

  return labels.length === 0 ? name : `${name} ${labels}`;
};
