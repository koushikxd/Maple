import { type FunctionReference, getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchAuthQuery = vi.fn();
const fetchAuthAction = vi.fn();

vi.mock("@/lib/auth-server", () => ({
  fetchAuthQuery: (...args: unknown[]) => fetchAuthQuery(...args),
  fetchAuthAction: (...args: unknown[]) => fetchAuthAction(...args),
}));

const { createQaTools } = await import("@/lib/agent/tools");

const PROJECT = "project_123";

const run = (
  tool: ReturnType<typeof createQaTools>[keyof ReturnType<
    typeof createQaTools
  >],
  input: Record<string, unknown>
) =>
  (tool.execute as (args: Record<string, unknown>) => Promise<unknown>)(input);

const firstCall = (): [FunctionReference<"query">, Record<string, unknown>] => {
  const call = fetchAuthQuery.mock.calls[0];
  if (!call) {
    throw new Error("fetchAuthQuery was not called");
  }
  return [
    call[0] as FunctionReference<"query">,
    call[1] as Record<string, unknown>,
  ];
};

const firstActionCall = (): [
  FunctionReference<"action">,
  Record<string, unknown>,
] => {
  const call = fetchAuthAction.mock.calls[0];
  if (!call) {
    throw new Error("fetchAuthAction was not called");
  }
  return [
    call[0] as FunctionReference<"action">,
    call[1] as Record<string, unknown>,
  ];
};

describe("createQaTools", () => {
  beforeEach(() => {
    fetchAuthQuery.mockReset();
    fetchAuthQuery.mockResolvedValue({ ok: true });
    fetchAuthAction.mockReset();
    fetchAuthAction.mockResolvedValue({ ok: true });
  });

  it("scopes every query to the closure projectId, not a tool arg", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.listRuns, { limit: 5 });

    const [, args] = firstCall();
    expect(args.projectId).toBe(PROJECT);
  });

  it("maps listRuns input to search:listRuns", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.listRuns, { limit: 3 });

    const [ref, args] = firstCall();
    expect(getFunctionName(ref)).toBe("search:listRuns");
    expect(args).toEqual({ projectId: PROJECT, limit: 3 });
  });

  it("maps searchMetrics input through to the query args", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.searchMetrics, {
      runId: "run_1",
      kind: "latency",
      text: "p99",
      limit: 10,
    });

    const [ref, args] = firstCall();
    expect(getFunctionName(ref)).toBe("search:searchMetrics");
    expect(args).toEqual({
      projectId: PROJECT,
      runId: "run_1",
      kind: "latency",
      text: "p99",
      limit: 10,
    });
  });

  it("maps readSeries metricId through", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.readSeries, { metricId: "metric_1" });

    const [ref, args] = firstCall();
    expect(getFunctionName(ref)).toBe("search:readSeries");
    expect(args.metricId).toBe("metric_1");
    expect(args.projectId).toBe(PROJECT);
  });

  it("maps readSteps to search:readSteps keyed by jobId", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.readSteps, { jobId: "job_1", startOrder: 2 });

    const [ref, args] = firstCall();
    expect(getFunctionName(ref)).toBe("search:readSteps");
    expect(args).toEqual({
      projectId: PROJECT,
      jobId: "job_1",
      startOrder: 2,
      limit: undefined,
    });
  });

  it("maps queryPrometheus through fetchAuthAction to search:queryPrometheus", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.queryPrometheus, {
      query: "up",
      connectionId: "conn_1",
      start: 1,
      end: 2,
    });

    expect(fetchAuthQuery).not.toHaveBeenCalled();
    const [ref, args] = firstActionCall();
    expect(getFunctionName(ref)).toBe("search:queryPrometheus");
    expect(args).toEqual({
      projectId: PROJECT,
      connectionId: "conn_1",
      query: "up",
      start: 1,
      end: 2,
    });
  });

  it("returns a validated visualization request without fetching data", async () => {
    const tools = createQaTools(PROJECT);

    const result = await run(tools.showVisualization, {
      visual: { kind: "performanceTrend", range: "30d" },
    });

    expect(result).toEqual({
      visual: { kind: "performanceTrend", range: "30d" },
    });
    expect(fetchAuthQuery).not.toHaveBeenCalled();
    expect(fetchAuthAction).not.toHaveBeenCalled();
  });

  it("returns the query result from execute", async () => {
    fetchAuthQuery.mockResolvedValue([{ run: "x" }]);
    const tools = createQaTools(PROJECT);

    const result = await run(tools.listRuns, {});

    expect(result).toEqual([{ run: "x" }]);
  });

  it("ignores any projectId a model tries to pass in tool input", async () => {
    const tools = createQaTools(PROJECT);

    await run(tools.searchExtracts, {
      text: "errors",
      projectId: "attacker_project",
    });

    const [, args] = firstCall();
    expect(args.projectId).toBe(PROJECT);
  });
});
