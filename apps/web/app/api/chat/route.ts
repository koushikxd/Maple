import { toAISdkStream } from "@mastra/ai-sdk";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { agentModeSchema } from "@/lib/agent/mode";
import { createQaAgent } from "@/lib/agent/qa";
import {
  type ChatVisual,
  chatVisualResultSchema,
} from "@/lib/assistant/visual";
import { isAuthenticated } from "@/lib/auth-server";

/** Citation chip, matching the backend `evidence` validator and `<EvidenceList>`. */
type Evidence = {
  kind: string;
  id: string;
  label: string;
};

const EVIDENCE_KINDS = new Set([
  "connection",
  "metric",
  "artifact",
  "extract",
  "step",
  "run",
  "report",
]);

const isEvidence = (value: unknown): value is Evidence =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Evidence).kind === "string" &&
  EVIDENCE_KINDS.has((value as Evidence).kind) &&
  typeof (value as Evidence).id === "string" &&
  typeof (value as Evidence).label === "string";

/**
 * Walk an arbitrary tool result and pull out every `evidence` object. The QA
 * tools return rows shaped `{ <entity>, evidence }` (or `{ ..., evidence: [] }`),
 * so the citations live nested in the output rather than at a fixed path. This
 * recursion is bounded by the (small) tool-result payloads.
 */
const collectEvidence = (value: unknown, into: Evidence[]) => {
  if (isEvidence(value)) {
    into.push({ kind: value.kind, id: value.id, label: value.label });
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectEvidence(item, into);
    }
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) {
      collectEvidence(item, into);
    }
  }
};

const collectVisuals = (value: unknown, into: ChatVisual[]) => {
  const parsed = chatVisualResultSchema.safeParse(value);
  if (parsed.success) {
    into.push(parsed.data.visual);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectVisuals(item, into);
    }
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) {
      collectVisuals(item, into);
    }
  }
};

/** A streamed part carrying a tool's output, as emitted by `toAISdkStream` v6. */
const toolOutput = (part: unknown): unknown => {
  if (typeof part !== "object" || part === null) {
    return;
  }
  const { type, output } = part as { type?: unknown; output?: unknown };
  return typeof type === "string" && type.startsWith("tool-")
    ? output
    : undefined;
};

const visualKeyOf = (visual: ChatVisual): string => JSON.stringify(visual);

const VISUAL_REQUEST_PATTERN =
  /\b(show|chart|plot|graph|visuali[sz]e|render|display)\b/;

const requestedVisualOf = (text: string): ChatVisual | null => {
  const normalized = text.toLowerCase();
  const asksForVisual = VISUAL_REQUEST_PATTERN.test(normalized);

  if (!asksForVisual) {
    return null;
  }

  let range: ChatVisual["range"] = "30d";
  if (normalized.includes("7 day") || normalized.includes("7d")) {
    range = "7d";
  } else if (normalized.includes("all")) {
    range = "all";
  }

  if (
    normalized.includes("verdict") ||
    normalized.includes("pass fail") ||
    normalized.includes("passed failed")
  ) {
    return { kind: "verdictMix", range };
  }

  if (
    normalized.includes("throughput") ||
    normalized.includes("request volume") ||
    normalized.includes("requests")
  ) {
    return { kind: "throughput", range };
  }

  if (normalized.includes("recent run") || normalized.includes("runs table")) {
    return { kind: "recentRuns", range, limit: 5 };
  }

  if (
    normalized.includes("trend") ||
    normalized.includes("latency") ||
    normalized.includes("p95") ||
    normalized.includes("dashboard")
  ) {
    return { kind: "performanceTrend", range };
  }

  return null;
};

const bodySchema = z.object({
  agentMode: agentModeSchema.optional(),
  messages: z.unknown(),
  projectId: z.string().optional(),
});

const CONTEXT_MESSAGE_LIMIT = 8;
const CONTEXT_TEXT_LIMIT = 600;
const CONTEXT_TOTAL_LIMIT = 2400;

const textPartsOf = (source: UIMessage): string[] =>
  source.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text.trim())
    .filter((part) => part.length > 0);

const textOf = (source: UIMessage): string => textPartsOf(source).join("\n\n");

const contextTextOf = (source: UIMessage): string =>
  textOf(source).slice(0, CONTEXT_TEXT_LIMIT);

const escapeXml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const textMessageOf = (source: UIMessage): UIMessage | null => {
  if (source.role !== "user" && source.role !== "assistant") {
    return null;
  }

  const text = contextTextOf(source);
  if (text.length === 0) {
    return null;
  }

  return {
    id: source.id,
    role: source.role,
    parts: [{ type: "text", text }],
  };
};

const getContextText = (messages: UIMessage[]): string => {
  const window = messages
    .map(textMessageOf)
    .filter((message): message is UIMessage => message !== null)
    .slice(-CONTEXT_MESSAGE_LIMIT, -1);

  return window
    .map((message) => {
      const label = message.role === "user" ? "User" : "Assistant";
      return `${label}: ${escapeXml(contextTextOf(message))}`;
    })
    .join("\n\n")
    .slice(0, CONTEXT_TOTAL_LIMIT);
};

const getCurrentUserMessage = (messages: UIMessage[]): UIMessage | null => {
  const source = messages.at(-1);
  if (source?.role !== "user") {
    return null;
  }

  const text = textOf(source);
  if (text.length === 0) {
    return null;
  }

  return {
    id: source.id,
    role: "user",
    parts: [{ type: "text", text }],
  };
};

const withContextText = (message: UIMessage, context: string): UIMessage => {
  if (context.length === 0) {
    return message;
  }

  const text = textOf(message);
  return {
    id: message.id,
    role: "user",
    parts: [
      {
        type: "text",
        text: `<session_context>\n${context}\n</session_context>\n\n<current_question>\n${escapeXml(text)}\n</current_question>`,
      },
    ],
  };
};

export const POST = async (request: Request) => {
  if (!(await isAuthenticated())) {
    return new Response("Unauthorized", { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return new Response("Invalid request body", { status: 400 });
  }

  const validated = await safeValidateUIMessages<UIMessage>({
    messages: parsed.data.messages,
  });
  if (!validated.success) {
    return new Response("Invalid messages", { status: 400 });
  }

  const current = getCurrentUserMessage(validated.data);
  if (!current) {
    return new Response("Invalid messages", { status: 400 });
  }
  const requestedVisual = requestedVisualOf(textOf(current));
  const messages = [withContextText(current, getContextText(validated.data))];
  const originalMessages = [current];

  const resolvedProjectId =
    parsed.data.projectId ?? process.env.MAPLE_DEMO_PROJECT_ID;

  if (!resolvedProjectId) {
    return new Response("Missing projectId", { status: 400 });
  }

  const agentMode = parsed.data.agentMode;
  const agent = createQaAgent(resolvedProjectId, agentMode);
  // Mastra vendors ai v6 types, so bridge after AI SDK validation.
  const stream = await agent.stream(
    messages as Parameters<typeof agent.stream>[0],
    {
      providerOptions: {
        openai: { serviceTier: "priority", promptCacheKey: "maple-qa-v3" },
      },
    }
  );

  const uiMessageStream = createUIMessageStream({
    originalMessages,
    execute: async ({ writer }) => {
      const citations: Evidence[] = [];
      const seen = new Set<string>();
      const visuals: ChatVisual[] = requestedVisual ? [requestedVisual] : [];
      const seenVisuals = new Set<string>();

      writer.write({
        type: "data-agentMode",
        id: "agentMode",
        data: agentMode ?? null,
      });

      if (requestedVisual) {
        seenVisuals.add(visualKeyOf(requestedVisual));
        writer.write({
          type: "data-visualizations",
          id: "visualizations",
          data: visuals,
        });
      }

      for await (const part of toAISdkStream(stream, {
        from: "agent",
        version: "v6",
      })) {
        await writer.write(part);

        // As tools resolve, harvest their cited evidence and stream it as a
        // single growing `data-citations` part the client renders as chips.
        const output = toolOutput(part);
        if (output === undefined) {
          continue;
        }

        const found: Evidence[] = [];
        collectEvidence(output, found);
        let added = false;
        for (const item of found) {
          const key = `${item.kind}:${item.id}`;
          if (!seen.has(key)) {
            seen.add(key);
            citations.push(item);
            added = true;
          }
        }

        if (added) {
          writer.write({
            type: "data-citations",
            id: "citations",
            data: citations.slice(0, 12),
          });
        }

        const foundVisuals: ChatVisual[] = [];
        collectVisuals(output, foundVisuals);
        let addedVisual = false;
        for (const visual of foundVisuals) {
          const key = visualKeyOf(visual);
          if (!seenVisuals.has(key)) {
            seenVisuals.add(key);
            visuals.push(visual);
            addedVisual = true;
          }
        }

        if (addedVisual) {
          writer.write({
            type: "data-visualizations",
            id: "visualizations",
            data: visuals.slice(0, 4),
          });
        }
      }
    },
  });

  return createUIMessageStreamResponse({ stream: uiMessageStream });
};
