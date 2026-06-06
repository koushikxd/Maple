"use client";

import { ArrowUp } from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";

export type ChatMessageDraft = {
  message: string;
};

export type ChatInputProps = {
  onSendMessage: (data: ChatMessageDraft) => void;
};

export const ChatInput = ({
  onSendMessage,
}: ChatInputProps): React.ReactElement => {
  const [message, setMessage] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 384)}px`;
  }, [message]);

  const handleSend = () => {
    if (!message.trim()) {
      return;
    }
    onSendMessage({ message });
    setMessage("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const hasContent = message.trim().length > 0;

  return (
    <div className="mx-auto w-full max-w-2xl px-2 md:px-0">
      <div className="flex cursor-text flex-col gap-2 rounded-2xl border border-border bg-background px-3 py-3 shadow-sm transition-shadow focus-within:shadow-md">
        <textarea
          autoFocus
          className="no-scrollbar max-h-96 min-h-[2.5rem] w-full resize-none border-0 bg-transparent px-1 text-[15px] text-foreground leading-relaxed outline-none placeholder:text-muted-foreground focus:ring-0"
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your load-test runs…"
          ref={textareaRef}
          rows={1}
          value={message}
        />

        <div className="flex items-center justify-end">
          <button
            aria-label="Send message"
            className={`inline-flex size-8 items-center justify-center rounded-xl transition-colors active:scale-95 ${
              hasContent
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "cursor-default bg-primary/30 text-primary-foreground/60"
            }`}
            disabled={!hasContent}
            onClick={handleSend}
            type="button"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
