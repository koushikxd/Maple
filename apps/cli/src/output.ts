import type {
  CliError,
  CommandResult,
  ErrorTarget,
  Io,
  Json,
  Mode,
  Progress,
} from "./types";

type Style = (value: string) => string;

type Palette = {
  readonly heading: Style;
  readonly label: Style;
  readonly dim: Style;
  readonly good: Style;
  readonly warn: Style;
  readonly bad: Style;
};

type TableRow = Record<string, string>;

const ANSI = {
  bad: "\u001b[31m",
  dim: "\u001b[2m",
  good: "\u001b[32m",
  heading: "\u001b[36m",
  label: "\u001b[1m",
  reset: "\u001b[0m",
  warn: "\u001b[33m",
} as const;

const LIST_COLUMNS = ["id", "name", "title", "status", "severity", "updated"];
const MIN_WIDTH = 8;
const DEFAULT_WIDTH = 100;

export const getMode = (io: Io, forced: boolean): Mode =>
  forced || io.stdout.isTTY !== true ? "json" : "text";

export const writeJson = (io: Io, data: Json): void => {
  io.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
};

const writeJsonError = (io: Io, data: Json, target: ErrorTarget): void => {
  const body = `${JSON.stringify(data, null, 2)}\n`;
  if (target === "stdout") {
    io.stdout.write(body);
    return;
  }
  io.stderr.write(body);
};

export const createProgress = (io: Io, mode: Mode): Progress => ({
  step: (label) => {
    if (mode === "text") {
      io.stderr.write(`${label}\n`);
    }
  },
});

const color =
  (open: string): Style =>
  (value) =>
    `${open}${value}${ANSI.reset}`;

const getPalette = (enabled: boolean): Palette => {
  if (!enabled) {
    const plain: Style = (value) => value;
    return {
      bad: plain,
      dim: plain,
      good: plain,
      heading: plain,
      label: plain,
      warn: plain,
    };
  }
  return {
    bad: color(ANSI.bad),
    dim: color(ANSI.dim),
    good: color(ANSI.good),
    heading: color(ANSI.heading),
    label: color(ANSI.label),
    warn: color(ANSI.warn),
  };
};

const isRecord = (value: Json): value is Record<string, Json> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getString = (
  record: Record<string, Json>,
  key: string
): string | undefined => {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
};

const formatId = (value: Json): string => {
  if (typeof value !== "string") {
    return "";
  }
  return value;
};

const formatTime = (value: Json): string => {
  if (typeof value !== "number") {
    return "";
  }
  return new Date(value).toLocaleString();
};

const formatBytes = (value: number): string => {
  const units = ["B", "KB", "MB", "GB"] as const;
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const formatValue = (value: Json): string => {
  if (value === null) {
    return "null";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? "" : "s"}`;
  }
  return JSON.stringify(value);
};

const formatMultiline = (value: Json, depth = 0): string[] => {
  const indent = "  ".repeat(depth);
  if (value === null || typeof value !== "object") {
    return [`${indent}${formatValue(value)}`];
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return [`${indent}[]`];
    }
    return value.flatMap((item, index) => {
      const prefix = `${indent}${index + 1}. `;
      if (item === null || typeof item !== "object") {
        return [`${prefix}${formatValue(item)}`];
      }
      const [first, ...rest] = formatMultiline(item, depth + 1);
      return [`${prefix}${(first ?? "").trimStart()}`, ...rest];
    });
  }
  const entries = Object.entries(value);
  if (entries.length === 0) {
    return [`${indent}{}`];
  }
  return entries.flatMap(([key, nested]) => {
    if (nested === null || typeof nested !== "object") {
      return [`${indent}${key}: ${formatValue(nested)}`];
    }
    return [`${indent}${key}:`, ...formatMultiline(nested, depth + 1)];
  });
};

const getStatus = (record: Record<string, Json>): string =>
  getString(record, "status") ?? getString(record, "verdict") ?? "";

const applySemantic = (
  value: string,
  palette: Palette,
  source = value
): string => {
  const token = source.toLowerCase();
  if (["ready", "passed", "done", "resolved", "succeeded"].includes(token)) {
    return palette.good(value);
  }
  if (
    ["running", "generating", "queued", "processing", "pending"].includes(token)
  ) {
    return palette.warn(value);
  }
  if (["failed", "critical", "high", "error", "open"].includes(token)) {
    return palette.bad(value);
  }
  if (["low", "medium", "acknowledged"].includes(token)) {
    return palette.warn(value);
  }
  return value;
};

const getItemRecord = (item: Json): Record<string, Json> | undefined => {
  if (!isRecord(item)) {
    return;
  }
  const keys = ["project", "run", "report", "finding", "artifact", "step"];
  for (const key of keys) {
    const value = item[key] ?? null;
    if (isRecord(value)) {
      return value;
    }
  }
  return item;
};

const getRows = (data: Json): TableRow[] => {
  if (!Array.isArray(data)) {
    return [];
  }
  return data.flatMap((item) => {
    const record = getItemRecord(item);
    if (!record) {
      return [];
    }
    const row = {
      id: formatId(record._id ?? null),
      name: getString(record, "name") ?? "",
      severity: getString(record, "severity") ?? "",
      status: getStatus(record),
      title: getString(record, "title") ?? "",
      updated: formatTime(record.updatedAt ?? record._creationTime ?? null),
    };
    return [row];
  });
};

const getWidth = (io: Io): number =>
  Math.max(60, Math.min(io.stdout.columns ?? DEFAULT_WIDTH, 140));

const getActiveColumns = (rows: readonly TableRow[]): string[] =>
  LIST_COLUMNS.filter((column) => rows.some((row) => row[column]));

const getColumnWidths = (
  columns: readonly string[],
  rows: readonly TableRow[],
  width: number
): Record<string, number> => {
  const gaps = Math.max(0, columns.length - 1) * 2;
  const available = width - gaps;
  const base = Object.fromEntries(
    columns.map((column) => [
      column,
      Math.max(
        MIN_WIDTH,
        Math.min(
          column === "id" ? 28 : 32,
          Math.max(
            column.length,
            ...rows.map((row) => (row[column] ?? "").length)
          )
        )
      ),
    ])
  ) as Record<string, number>;
  let total = Object.values(base).reduce((sum, value) => sum + value, 0);
  while (total > available) {
    const next = Object.entries(base)
      .filter(([, value]) => value > MIN_WIDTH)
      .sort((a, b) => b[1] - a[1])[0];
    if (!next) {
      break;
    }
    base[next[0]] = (base[next[0]] ?? MIN_WIDTH) - 1;
    total -= 1;
  }
  return base;
};

const truncate = (value: string, width: number): string => {
  if (value.length <= width) {
    return value.padEnd(width);
  }
  if (width <= 1) {
    return ".";
  }
  return `${value.slice(0, Math.max(0, width - 3))}...`;
};

const renderTable = (
  rows: readonly TableRow[],
  io: Io,
  palette: Palette
): string[] => {
  if (rows.length === 0) {
    return [palette.dim("No rows.")];
  }
  const columns = getActiveColumns(rows);
  const widths = getColumnWidths(columns, rows, getWidth(io));
  const header = columns
    .map((column) =>
      truncate(column.toUpperCase(), widths[column] ?? MIN_WIDTH)
    )
    .join("  ");
  const line = columns
    .map((column) => palette.dim("-".repeat(widths[column] ?? MIN_WIDTH)))
    .join("  ");
  const body = rows.map((row) =>
    columns
      .map((column) => {
        const raw = row[column] ?? "";
        const value = truncate(raw, widths[column] ?? MIN_WIDTH);
        return column === "status" || column === "severity"
          ? applySemantic(value, palette, raw)
          : value;
      })
      .join("  ")
  );
  return [palette.label(header), line, ...body];
};

const addField = (
  lines: string[],
  palette: Palette,
  label: string,
  value: Json | undefined
): void => {
  if (value === undefined) {
    return;
  }
  const shown =
    label === "size" && typeof value === "number"
      ? formatBytes(value)
      : formatValue(value);
  if (value !== null && typeof value === "object") {
    lines.push(`${palette.label(`${label}:`)}`);
    lines.push(...formatMultiline(value, 1));
    return;
  }
  const styled =
    label === "status" || label === "severity" || label === "verdict"
      ? applySemantic(shown, palette)
      : shown;
  lines.push(`${palette.label(`${label}:`)} ${styled}`);
};

const renderRecord = (
  record: Record<string, Json>,
  palette: Palette
): string[] => {
  const lines: string[] = [];
  const ordered = [
    "_id",
    "name",
    "title",
    "status",
    "severity",
    "verdict",
    "runId",
    "reportId",
    "artifactId",
    "source",
    "kind",
    "size",
    "summary",
    "recommendation",
    "evidence",
    "error",
    "updatedAt",
  ];
  for (const key of ordered) {
    addField(lines, palette, key, record[key]);
  }
  for (const [key, value] of Object.entries(record)) {
    if (!ordered.includes(key)) {
      addField(lines, palette, key, value);
    }
  }
  return lines;
};

const renderDetail = (data: Json, palette: Palette): string[] => {
  if (isRecord(data)) {
    const primary = getPrimaryRecord(data);
    const lines = renderRecord(primary, palette);
    if (Array.isArray(data.findings)) {
      lines.push("", palette.label("findings:"));
      lines.push(
        ...renderTable(getRows(data.findings), { stdout: {} } as Io, palette)
      );
    }
    if (Array.isArray(data.metrics)) {
      lines.push("", palette.label("metrics:"));
      for (const metric of data.metrics.slice(0, 8)) {
        lines.push(`  ${formatValue(metric)}`);
      }
    }
    return lines;
  }
  return [formatValue(data)];
};

const getPrimaryRecord = (data: Record<string, Json>): Record<string, Json> => {
  for (const key of ["report", "run", "artifact", "finding"]) {
    const value = data[key] ?? null;
    if (isRecord(value)) {
      return value;
    }
  }
  return data;
};

export const formatText = (
  result: CommandResult,
  io: Io,
  colorEnabled = io.stdout.isTTY === true && io.env.NO_COLOR === undefined
): string => {
  const palette = getPalette(colorEnabled);
  const lines = [palette.heading(result.title), ""];
  if (result.title === "Maple CLI") {
    lines.push(...renderHelp(result.data, palette));
    return `${lines.join("\n")}\n`;
  }
  const rows = getRows(result.data);
  lines.push(
    ...(Array.isArray(result.data)
      ? renderTable(rows, io, palette)
      : renderDetail(result.data, palette))
  );
  return `${lines.join("\n")}\n`;
};

const renderHelp = (data: Json, palette: Palette): string[] => {
  if (!(isRecord(data) && Array.isArray(data.commands))) {
    return renderDetail(data, palette);
  }
  const lines = [palette.label("Usage:"), "  maple <command> [--json]"];
  lines.push("", palette.label("Commands:"));
  for (const command of data.commands) {
    lines.push(`  ${formatValue(command)}`);
  }
  lines.push("", "Use --json or pipe output for machine-readable JSON.");
  return lines;
};

export const render = (io: Io, result: CommandResult): void => {
  io.stdout.write(formatText(result, io));
};

export const writeError = (
  io: Io,
  error: CliError,
  mode: Mode,
  target: ErrorTarget = "stderr"
): void => {
  if (mode === "json") {
    writeJsonError(io, { error }, target);
    return;
  }
  const hint =
    error.code === "auth" && !error.message.includes("maple login")
      ? " Run `maple login`."
      : "";
  io.stderr.write(`Error: ${error.message}${hint}\n`);
};
