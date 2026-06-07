import { toAISdkStream } from "@mastra/ai-sdk";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { createQaAgent } from "@/lib/agent/qa";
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

const bodySchema = z.object({
  messages: z.unknown(),
  projectId: z.string().optional(),
});

const getCurrentUserMessage = (messages: UIMessage[]): UIMessage | null => {
  const source = messages
    .slice()
    .reverse()
    .find((message) => message.role === "user");

  if (!source) {
    return null;
  }

  const text = source.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text.trim())
    .filter((part) => part.length > 0)
    .join("\n\n");

  return text.length === 0
    ? null
    : {
        id: source.id,
        role: "user",
        parts: [{ type: "text", text }],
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

  const messages = [getCurrentUserMessage(validated.data)].filter(
    (message): message is UIMessage => message !== null
  );
  if (messages.length === 0) {
    return new Response("Invalid messages", { status: 400 });
  }

  const resolvedProjectId =
    parsed.data.projectId ?? process.env.MAPLE_DEMO_PROJECT_ID;

  if (!resolvedProjectId) {
    return new Response("Missing projectId", { status: 400 });
  }

  const agent = createQaAgent(resolvedProjectId);
  // Mastra vendors ai v6 types, so bridge after AI SDK validation.
  const stream = await agent.stream(
    messages as Parameters<typeof agent.stream>[0],
    {
      providerOptions: {
        openai: { serviceTier: "priority", promptCacheKey: "maple-qa-v1" },
      },
    }
  );

  const uiMessageStream = createUIMessageStream({
    originalMessages: messages,
    execute: async ({ writer }) => {
      const citations: Evidence[] = [];
      const seen = new Set<string>();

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
      }
    },
  });

  return createUIMessageStreamResponse({ stream: uiMessageStream });
};
