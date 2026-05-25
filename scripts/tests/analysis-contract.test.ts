import { describe, expect, it } from "vitest";
import {
  assertAnalysisContract,
  exportAnalysisFixture,
} from "../check-analysis-contract";

describe("Rust analysis output contract", () => {
  it("validates serialized output against the API report boundary", async () => {
    const output = assertAnalysisContract(await exportAnalysisFixture());

    expect(output.verdict).toBe("failed");
    expect(output.confidence).toBe("high");
    expect(output.primaryMetric).toBe("http_req_duration");
    expect(output.guard.practicalEffect).toBe(0.1);
    expect(output.findings[0]?.effectSize).toBeGreaterThan(0.1);
    expect(output.findings[0]?.reported?.name).toBe("p95");
    expect(output.findings[0]?.evidence[0]?.metricName).toBe(
      "http_req_duration"
    );
    expect(output.changePoints[0]?.metricName).toBe("http_req_duration");
    expect(output.correlations[0]?.relatedMetricName).toBe(
      "process_cpu_seconds_total"
    );
  });
});
