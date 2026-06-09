import { describe, expect, it, vi } from "vitest";
import { AGENT_MODES } from "@/lib/agent/mode";

vi.mock("@/lib/agent/tools", () => ({
  createQaTools: () => ({}),
}));

const { BASE_INSTRUCTIONS, getQaInstructions } = await import("@/lib/agent/qa");
const { createQaAgent } = await import("@/lib/agent/qa");

describe("getQaInstructions", () => {
  it("preserves the base evidence, in-window, and read-only rules", () => {
    const instructions = getQaInstructions("scout");

    expect(instructions).toContain(BASE_INSTRUCTIONS);
    expect(instructions).toContain("grounded only in stored evidence");
    expect(instructions).toContain("This transcript is not persisted");
    expect(instructions).toContain("not evidence");
    expect(instructions).toContain("read-only");
    expect(instructions).toContain("visualization-show");
    expect(instructions).toContain("never create chart data yourself");
  });

  it("injects one distinct mode section for each agent mode", () => {
    for (const mode of AGENT_MODES) {
      const instructions = getQaInstructions(mode.id);

      expect(instructions).toContain(`<mode id="${mode.id}">`);
      expect(instructions).toContain(mode.name);
      expect(instructions).toContain(mode.instruction);
    }
  });

  it("keeps mode tool priorities separate", () => {
    expect(getQaInstructions("scout")).toContain(
      "Prioritize run-list, finding-list, and report-list"
    );
    expect(getQaInstructions("sage")).toContain(
      "Prioritize report-list, report-get, report-steps, and finding-list"
    );
    expect(getQaInstructions("pulse")).toContain(
      "Prioritize metric-search and series-read"
    );
    expect(getQaInstructions("scribe")).toContain(
      "Prioritize extract-search, artifact-read, and report-steps"
    );
  });
});

describe("createQaAgent", () => {
  it("uses the base assistant identity when no mode is selected", () => {
    const agent = createQaAgent("project_123");

    expect(agent.id).toBe("qa");
    expect(agent.name).toBe("Cruize Q&A");
    expect(getQaInstructions()).toBe(BASE_INSTRUCTIONS);
  });
});
