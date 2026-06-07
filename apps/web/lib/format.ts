/**
 * Display formatters shared across analysis surfaces. All numeric output is
 * tabular-nums friendly (fixed fraction widths) so values line up in tables and
 * stat cards. Time helpers wrap `date-fns` for relative labels.
 */
import { formatDistanceToNow } from "date-fns";

/** Wall-clock span between two epoch-ms timestamps, e.g. `45s`, `3m 12s`. */
export const formatDuration = (startedAt: number, endedAt: number): string => {
  const seconds = Math.max(0, Math.round((endedAt - startedAt) / 1000));
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
};

/** A duration in milliseconds → `842 ms` or `1.24 s` past a second. */
export const formatLatency = (ms: number | undefined): string => {
  if (ms === undefined) {
    return "—";
  }
  if (ms < 1000) {
    return `${Math.round(ms)} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
};

/** A per-second rate → `1.2k/s`, `134/s`. */
export const formatRate = (rate: number | undefined): string => {
  if (rate === undefined) {
    return "—";
  }
  if (rate >= 1000) {
    return `${(rate / 1000).toFixed(1)}k/s`;
  }
  return `${rate.toFixed(rate < 10 ? 1 : 0)}/s`;
};

/** A ratio in [0,1] → percentage, e.g. `0.0123` → `1.23%`. */
export const formatPct = (ratio: number | undefined): string => {
  if (ratio === undefined) {
    return "—";
  }
  const pct = ratio * 100;
  return `${pct < 10 ? pct.toFixed(2) : pct.toFixed(1)}%`;
};

/** A plain integer count with thousands grouping. */
export const formatCount = (count: number | undefined): string =>
  count === undefined ? "—" : count.toLocaleString("en-US");

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

const formatBytes = (bytes: number): string => {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${BYTE_UNITS[unit]}`;
};

/** An infra metric value formatted for its unit. */
export const formatInfra = (
  value: number | undefined,
  unit: "percent" | "bytes" | "count"
): string => {
  if (value === undefined) {
    return "—";
  }
  if (unit === "bytes") {
    return formatBytes(value);
  }
  if (unit === "percent") {
    return `${value < 10 ? value.toFixed(2) : value.toFixed(1)}%`;
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
};

/** Relative time from now, e.g. `3 minutes ago`. */
export const relativeTime = (timestamp: number): string =>
  formatDistanceToNow(timestamp, { addSuffix: true });
