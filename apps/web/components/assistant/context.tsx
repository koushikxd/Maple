"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import type { Turn } from "@/components/assistant/thread";
import type { Evidence } from "@/components/evidence/evidence-list";
import { type AgentMode, agentModeSchema } from "@/lib/agent/mode";
import { useActiveProjectId } from "@/lib/api";
import { type ChatVisual, chatVisualSchema } from "@/lib/assistant/visual";

/** Chat messages carry a `citations` data part the route streams from tool results. */
type ChatMessage = UIMessage<
  never,
  {
    citations: Evidence[];
    agentMode: AgentMode | null;
    visualizations: ChatVisual[];
  }
>;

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

const agentModeOf = (message: ChatMessage): AgentMode | undefined => {
  const part = message.parts.find((p) => p.type === "data-agentMode");
  if (part?.type !== "data-agentMode") {
    return;
  }
  if (part.data === null) {
    return;
  }
  const parsed = agentModeSchema.safeParse(part.data);
  return parsed.success ? parsed.data : undefined;
};

const visualizationsOf = (message: ChatMessage): ChatVisual[] | undefined => {
  const part = message.parts.findLast((p) => p.type === "data-visualizations");
  if (part?.type !== "data-visualizations") {
    return;
  }
  const parsed = chatVisualSchema.array().safeParse(part.data);
  return parsed.success ? parsed.data : undefined;
};

/** Extract tool names from tool-invocation parts on an assistant message. */
const toolNamesOf = (message: ChatMessage): string[] => {
  if (!message.parts) return [];
  return message.parts
    .filter((p) => p.type === "dynamic-tool" || p.type.startsWith("tool-"))
    .map((p) => {
      if (p.type === "dynamic-tool") {
        return (p as unknown as { toolName: string }).toolName;
      }
      if (p.type.startsWith("tool-")) {
        return (
          (p as unknown as { toolName?: string }).toolName || p.type.slice(5)
        );
      }
      return null;
    })
    .filter((name): name is string => typeof name === "string");
};

/**
 * Fold the useChat message list into the question→answer `Turn` shape the
 * `Transcript` renders. Each user message pairs with the assistant reply that
 * follows it; a trailing user message with no reply yet is shown as pending.
 */
const toTurns = (
  messages: ChatMessage[],
  streaming: boolean,
  pendingMode: AgentMode | undefined
): Turn[] => {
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
      visualizations: reply ? visualizationsOf(reply) : undefined,
      agentMode: reply
        ? (agentModeOf(reply) ?? (streamingNow ? pendingMode : undefined))
        : pendingMode,
      toolNames: reply ? toolNamesOf(reply) : undefined,
      status: streamingNow ? "pending" : "done",
    });
  }

  return turns;
};

type AssistantContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Open the panel, optionally seeding the input with a question. */
  openAssistant: (prefill?: string) => void;
  /** The shared conversation, rendered identically by both surfaces. */
  turns: Turn[];
  busy: boolean;
  draft: string;
  setDraft: (value: string) => void;
  selectedMode: AgentMode | undefined;
  setSelectedMode: (mode: AgentMode | undefined) => void;
  /** Submit the current draft as the next turn. */
  send: () => void;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

/**
 * Single owner of the assistant conversation. Both the ⌘K panel and the
 * full-page `/chat` surface consume this one streaming thread, so switching
 * surfaces preserves the conversation and renders it the same way.
 */
export const AssistantProvider = ({ children }: PropsWithChildren) => {
  const projectId = useActiveProjectId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [pendingMode, setPendingMode] = useState<AgentMode | undefined>();
  const [selectedMode, setSelectedMode] = useState<AgentMode | undefined>();

  const { messages, sendMessage, status } = useChat<ChatMessage>({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      prepareSendMessagesRequest: ({ messages: outgoing }) => ({
        body: { agentMode: selectedMode, messages: outgoing, projectId },
      }),
    }),
  });

  const busy = status === "submitted" || status === "streaming";
  const turns = toTurns(messages as ChatMessage[], busy, pendingMode);

  const send = useCallback(() => {
    const question = draft.trim();
    if (!question || busy) {
      return;
    }
    setPendingMode(selectedMode);
    sendMessage({ text: question });
    setDraft("");
  }, [busy, draft, selectedMode, sendMessage]);

  const openAssistant = useCallback((prefill?: string) => {
    if (prefill !== undefined) {
      setDraft(prefill);
    }
    setOpen(true);
  }, []);

  const value = useMemo(
    () => ({
      open,
      setOpen,
      openAssistant,
      turns,
      busy,
      draft,
      setDraft,
      selectedMode,
      setSelectedMode,
      send,
    }),
    [open, openAssistant, turns, busy, draft, selectedMode, send]
  );

  return (
    <AssistantContext.Provider value={value}>
      {children}
    </AssistantContext.Provider>
  );
};

export const useAssistant = (): AssistantContextValue => {
  const ctx = useContext(AssistantContext);
  if (!ctx) {
    throw new Error("useAssistant must be used within an AssistantProvider");
  }
  return ctx;
};
