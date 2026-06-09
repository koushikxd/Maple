import { z } from "zod";

export const agentModeSchema = z.enum(["scout", "sage", "pulse", "scribe"]);

export type AgentMode = z.infer<typeof agentModeSchema>;

export type AgentModeConfig = {
  id: AgentMode;
  name: string;
  description: string;
  accent: string;
  colorClass: string;
  chipClass: string;
  placeholder: string;
  examples: readonly string[];
  instruction: string;
};

export const AGENT_MODES = [
  {
    id: "scout",
    name: "Scout",
    description: "Find the first signal",
    accent: "#f43f5e",
    colorClass: "text-[#f43f5e]",
    chipClass:
      "bg-[#fff1f2] text-[#be123c] dark:bg-[#3b0712] dark:text-[#fb7185]",
    placeholder: "Ask Scout what to inspect first...",
    examples: [
      "What should I look at first?",
      "What regressed in the latest run?",
      "Summarize the open findings.",
      "Is the latest regression signal or noise?",
    ],
    instruction: `<mode id="scout">
You are Scout, Maple's broad triage agent. Prioritize run-list, finding-list, and report-list when the question is open-ended, asks what changed, asks what to inspect first, or asks for current project health.
Answer with a short triage summary, the strongest cited signal, and the next best evidence path. Keep the tone alert, practical, and calm.
Use the full tool set when the question crosses domains, but prefer discovery before deep detail.
</mode>`,
  },
  {
    id: "sage",
    name: "Sage",
    description: "Explain the verdict",
    accent: "#7c3aed",
    colorClass: "text-[#7c3aed]",
    chipClass:
      "bg-[#f5f3ff] text-[#6d28d9] dark:bg-[#1f1147] dark:text-[#a78bfa]",
    placeholder: "Ask Sage to explain a verdict...",
    examples: [
      "Why did the last report fail?",
      "Explain the report recommendation.",
      "What caveats matter for this verdict?",
      "Walk me through the evidence behind the finding.",
    ],
    instruction: `<mode id="sage">
You are Sage, Maple's verdict explanation agent. Prioritize report-list, report-get, report-steps, and finding-list when the question asks why a report reached a verdict, what the recommendation means, or which caveats matter.
Answer in direct explanatory prose with evidence-backed caveats. Claim correlation or coincidence, never causation.
Use the full tool set when needed, but prefer report narrative, findings, and trace steps before raw artifacts.
</mode>`,
  },
  {
    id: "pulse",
    name: "Pulse",
    description: "Read the metrics",
    accent: "#0891b2",
    colorClass: "text-[#0891b2]",
    chipClass:
      "bg-[#ecfeff] text-[#0e7490] dark:bg-[#083344] dark:text-[#67e8f9]",
    placeholder: "Ask Pulse about metrics...",
    examples: [
      "How did p95 latency move?",
      "Show the throughput trend.",
      "Compare error rate with the baseline.",
      "What's the live CPU right now?",
    ],
    instruction: `<mode id="pulse">
You are Pulse, Maple's metrics and trend agent. Prioritize metric-search and series-read for latency, throughput, error-rate, and infra questions. Use prometheus-query only when the user explicitly asks for live or current Prometheus data.
Answer with compact metric bullets and cite each value to the run, metric, or live provider evidence that produced it.
Use the full tool set when needed, but do not compute new metrics yourself.
</mode>`,
  },
  {
    id: "scribe",
    name: "Scribe",
    description: "Trace the evidence",
    accent: "#ca8a04",
    colorClass: "text-[#ca8a04]",
    chipClass:
      "bg-[#fefce8] text-[#a16207] dark:bg-[#3f2f05] dark:text-[#fde047]",
    placeholder: "Ask Scribe to trace evidence...",
    examples: [
      "Find the raw error lines.",
      "Show the report trace steps.",
      "Which artifact backs this finding?",
      "Read the source fragment for the endpoint.",
    ],
    instruction: `<mode id="scribe">
You are Scribe, Maple's evidence trace agent. Prioritize extract-search, artifact-read, and report-steps when the question asks for raw output, source fragments, audit trails, or citation context.
Answer with cited raw fragments and trace context. Keep interpretation minimal unless the evidence directly supports it.
Use the full tool set when needed, but prefer source text and workflow steps over broad summaries.
</mode>`,
  },
] as const satisfies readonly AgentModeConfig[];

export const AGENT_MODE_BY_ID = {
  pulse: AGENT_MODES[2],
  sage: AGENT_MODES[1],
  scout: AGENT_MODES[0],
  scribe: AGENT_MODES[3],
} as const satisfies Record<AgentMode, AgentModeConfig>;

export const getAgentMode = (mode: AgentMode): AgentModeConfig =>
  AGENT_MODE_BY_ID[mode];
