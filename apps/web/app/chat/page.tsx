"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { useEffect, useRef } from "react";
import { Streamdown } from "streamdown";
import { ToolCall } from "@/components/chat/tool-call";
import { ChatInput, type ChatMessageDraft } from "@/components/ui/chat-input";

const PROJECT_ID = process.env.NEXT_PUBLIC_CRUIZE_DEMO_PROJECT_ID;

const Page = () => {
  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      prepareSendMessagesRequest: ({ messages: chatMessages }) => ({
        body: { messages: chatMessages, projectId: PROJECT_ID },
      }),
    }),
  });

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, status]);

  const handleSendMessage = (data: ChatMessageDraft) => {
    if (!data.message.trim()) {
      return;
    }

    sendMessage({ text: data.message });
  };

  const empty = messages.length === 0;

  if (empty) {
    return (
      <div className="mx-auto flex h-full w-full max-w-2xl flex-col items-center justify-center gap-8 px-4">
        <h2 className="text-center font-heading font-semibold text-3xl text-foreground tracking-tight">
          How can I help you today?
        </h2>
        <ChatInput onSendMessage={handleSendMessage} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col">
      <div className="no-scrollbar flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="flex flex-col gap-6 py-6">
          {messages.map((message) => (
            <Message
              key={message.id}
              message={message}
              streaming={status === "streaming"}
            />
          ))}
          {status === "submitted" && (
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" />
              Thinking…
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 border-border/60 border-t bg-background/80 pt-4 pb-6 backdrop-blur">
        <ChatInput onSendMessage={handleSendMessage} />
      </div>
    </div>
  );
};

type MessageProps = {
  message: ReturnType<typeof useChat>["messages"][number];
  streaming: boolean;
};

const Message = ({ message, streaming }: MessageProps) => {
  if (message.role === "user") {
    const text = message.parts
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("");

    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-muted px-4 py-2.5 text-foreground text-sm">
          <p className="whitespace-pre-wrap">{text}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {message.parts.map((part, index) => {
        if (part.type === "text") {
          return (
            <Streamdown
              className="prose prose-sm dark:prose-invert max-w-none prose-code:rounded prose-code:bg-muted prose-pre:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:font-mono prose-code:text-[0.85em] text-foreground text-sm prose-code:before:content-none prose-code:after:content-none"
              isAnimating={streaming}
              // biome-ignore lint/suspicious/noArrayIndexKey: parts have no stable id and stream in order
              key={index}
            >
              {part.text}
            </Streamdown>
          );
        }

        if (isToolUIPart(part)) {
          // biome-ignore lint/suspicious/noArrayIndexKey: parts have no stable id and stream in order
          return <ToolCall key={index} part={part} />;
        }

        return null;
      })}
    </div>
  );
};

export default Page;
