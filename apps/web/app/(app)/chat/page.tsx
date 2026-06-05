"use client";

import { useState } from "react";

import { ChatInput, type ChatMessageDraft } from "@/components/ui/chat-input";

type SentMessage = ChatMessageDraft & {
  id: string;
};

const Page = () => {
  const [sentMessages, setSentMessages] = useState<SentMessage[]>([]);

  const handleSendMessage = (data: ChatMessageDraft) => {
    setSentMessages((prev) => [...prev, { ...data, id: crypto.randomUUID() }]);
  };

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center p-4">
      <div className="flex w-full max-w-3xl flex-col items-center">
        <h2 className="mb-12 font-heading text-3xl text-foreground">
          How can I help you today?
        </h2>

        <ChatInput onSendMessage={handleSendMessage} />
      </div>

      {sentMessages.length > 0 && (
        <div className="mt-8 w-full max-w-2xl">
          {sentMessages.map((msg) => (
            <div
              className="mb-4 rounded-lg border border-border bg-muted p-4"
              key={msg.id}
            >
              <p className="text-muted-foreground">{msg.message}</p>
              {msg.files?.length > 0 && (
                <div className="mt-2 text-muted-foreground text-sm">
                  Attached: {msg.files.map((file) => file.file.name).join(", ")}
                </div>
              )}
              {msg.pastedContent?.length > 0 && (
                <div className="mt-2 text-muted-foreground text-sm">
                  Pasted: {msg.pastedContent.length} items
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Page;
