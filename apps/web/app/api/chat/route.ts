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

const bodySchema = z.object({
  messages: z.unknown(),
  projectId: z.string().optional(),
});

export const POST = async (request: Request) => {
  if (!(await isAuthenticated())) {
    return new Response("Unauthorized", { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return new Response("Invalid request body", { status: 400 });
  }

  const validated = await safeValidateUIMessages<UIMessage>({
    messages: parsed.data.messages,
  });
  if (!validated.success) {
    return new Response("Invalid messages", { status: 400 });
  }

  const resolvedProjectId =
    parsed.data.projectId ?? process.env.CRUIZE_DEMO_PROJECT_ID;

  if (!resolvedProjectId) {
    return new Response("Missing projectId", { status: 400 });
  }

  const messages = validated.data;
  const agent = createQaAgent(resolvedProjectId);
  // Mastra vendors ai v6 types, so bridge after AI SDK validation.
  const stream = await agent.stream(
    messages as Parameters<typeof agent.stream>[0],
    {
      providerOptions: {
        openai: { serviceTier: "priority", promptCacheKey: "cruize-qa-v1" },
      },
    }
  );

  const uiMessageStream = createUIMessageStream({
    originalMessages: messages,
    execute: async ({ writer }) => {
      for await (const part of toAISdkStream(stream, {
        from: "agent",
        version: "v6",
      })) {
        await writer.write(part);
      }
    },
  });

  return createUIMessageStreamResponse({ stream: uiMessageStream });
};
