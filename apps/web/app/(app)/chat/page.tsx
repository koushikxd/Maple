"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useState } from "react";

import {
  Composer,
  ExamplePrompts,
  Transcript,
  type Turn,
} from "@/components/assistant/thread";
import type { Evidence } from "@/components/evidence/evidence-list";
import { useScrollToBottom } from "@/hooks/use-scroll-to-bottom";
import { useActiveProjectId } from "@/lib/api";

/** Chat messages carry a `citations` data part the route streams from tool results. */
type ChatMessage = UIMessage<never, { citations: Evidence[] }>;

/** Flatten a streamed message's text parts into the answer string. */
const textOf = (message: ChatMessage): string =>
  message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");

/** Pull the latest citations data part off a message, if any. */
const citationsOf = (message: ChatMessage): Evidence[] | undefined => {
  const part = message.parts.find((p) => p.type === "data-citations");
  return part?.type === "data-citations" ? part.data : undefined;
};

/**
 * Fold the useChat message list into the question→answer `Turn` shape the
 * `Transcript` renders. Each user message pairs with the assistant reply that
 * follows it; a trailing user message with no reply yet is shown as pending.
 */
const toTurns = (messages: ChatMessage[], streaming: boolean): Turn[] => {
  const turns: Turn[] = [];

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    if (message?.role !== "user") {
      continue;
    }

    const next = messages[i + 1];
    const reply = next?.role === "assistant" ? next : null;
    const isLast = i + 1 >= messages.length - 1;
    const streamingNow = !reply || (streaming && isLast);

    turns.push({
      id: message.id,
      question: textOf(message),
      answer: reply ? textOf(reply) : undefined,
      citations: reply ? citationsOf(reply) : undefined,
      status: streamingNow ? "pending" : "done",
    });
  }

  return turns;
};

const Page = () => {
  const projectId = useActiveProjectId();
  const { messages, sendMessage, status } = useChat<ChatMessage>({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      prepareSendMessagesRequest: ({ messages: outgoing }) => ({
        body: { messages: outgoing, projectId },
      }),
    }),
  });
  const [draft, setDraft] = useState("");

  const busy = status === "submitted" || status === "streaming";
  const turns = toTurns(messages as ChatMessage[], busy);
  const scrollRef = useScrollToBottom<HTMLDivElement>(messages.length);

  const onSend = () => {
    const question = draft.trim();
    if (!question || busy) {
      return;
    }
    sendMessage({ text: question });
    setDraft("");
  };

  const empty = turns.length === 0;

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col">
      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-12">
          <div className="w-full space-y-1.5 text-center">
            <h1 className="font-semibold text-3xl tracking-tight">
              Ask about this project
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Grounded in this project's runs, reports, and findings. Every
              answer cites the evidence it drew from.
            </p>
          </div>

          <div className="w-full space-y-6">
            <Composer
              busy={busy}
              onChange={setDraft}
              onSubmit={onSend}
              value={draft}
            />
            <ExamplePrompts
              onPick={(text) => {
                setDraft(text);
              }}
            />
          </div>
        </div>
      ) : (
        <>
          <div
            className="no-scrollbar flex-1 overflow-auto py-8"
            ref={scrollRef}
          >
            <Transcript turns={turns} />
          </div>
          <div className="sticky bottom-0 bg-background pt-3 pb-6">
            <Composer
              busy={busy}
              onChange={setDraft}
              onSubmit={onSend}
              value={draft}
            />
          </div>
        </>
      )}
    </div>
  );
};

export default Page;
