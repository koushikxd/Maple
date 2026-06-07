import { describe, expect, it } from "bun:test";
import { formatText } from "../src/output";
import type { CommandResult, Io } from "../src/types";

const getIo = (isTTY = true, env: Record<string, string | undefined> = {}) =>
  ({
    argv: [],
    env,
    stderr: { write: () => undefined },
    stdin: new ReadableStream<Uint8Array>(),
    stdout: {
      columns: 80,
      isTTY,
      write: () => undefined,
    },
  }) satisfies Io;

describe("text formatter", () => {
  it("renders report detail labels and values", () => {
    const result = {
      data: {
        findings: [
          {
            _id: "finding-1",
            severity: "high",
            status: "open",
            title: "Latency regression",
            updatedAt: 1_782_864_000_000,
          },
        ],
        report: {
          _id: "report-1",
          evidence: [{ id: "metric-1", kind: "metric" }],
          status: "ready",
          summary: { body: "p95 increased", headline: "Checkout p95 up" },
          title: "Checkout p95 regression",
          verdict: "failed",
        },
      },
      title: "reports get",
    } satisfies CommandResult;

    const text = formatText(result, getIo(), false);

    expect(text).toContain("reports get");
    expect(text).toContain("title:");
    expect(text).toContain("Checkout p95 regression");
    expect(text).toContain("verdict:");
    expect(text).toContain("failed");
    expect(text).toContain("summary:");
    expect(text).toContain("headline: Checkout p95 up");
    expect(text).toContain("evidence:");
    expect(text).toContain("id: metric-1");
    expect(text).toContain("findings:");
    expect(text).toContain("SEVERITY");
    expect(text).toContain("Latency regression");
  });

  it("renders findings list as a table without color when disabled", () => {
    const result = {
      data: [
        {
          _id: "finding-1",
          severity: "high",
          status: "open",
          title: "Latency regression",
          updatedAt: 1_782_864_000_000,
        },
      ],
      title: "findings list",
    } satisfies CommandResult;

    const text = formatText(result, getIo(false, { NO_COLOR: "1" }));

    expect(text).toContain("findings list");
    expect(text).toContain("ID");
    expect(text).toContain("TITLE");
    expect(text).toContain("STATUS");
    expect(text).toContain("SEVERITY");
    expect(text).toContain("Latency regression");
    expect(text).not.toContain("\u001b[");
  });
});
