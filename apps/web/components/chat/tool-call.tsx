"use client";

import { type DynamicToolUIPart, getToolName, type ToolUIPart } from "ai";
import { ChevronRightIcon, WrenchIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";

type AnyToolUIPart = ToolUIPart | DynamicToolUIPart;
type BadgeVariant = NonNullable<ComponentProps<typeof Badge>["variant"]>;

const STATE_LABEL: Record<ToolUIPart["state"], string> = {
  "input-streaming": "calling…",
  "input-available": "running…",
  "approval-requested": "awaiting approval",
  "approval-responded": "approved",
  "output-available": "done",
  "output-error": "error",
  "output-denied": "denied",
};

const STATE_VARIANT: Record<ToolUIPart["state"], BadgeVariant> = {
  "input-streaming": "secondary",
  "input-available": "secondary",
  "approval-requested": "outline",
  "approval-responded": "outline",
  "output-available": "default",
  "output-error": "destructive",
  "output-denied": "destructive",
};

const formatJson = (value: unknown) => {
  if (value === undefined) {
    return "";
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

type ToolCallProps = {
  part: AnyToolUIPart;
};

export const ToolCall = ({ part }: ToolCallProps) => {
  const name = getToolName(part);
  const output = part.state === "output-available" ? part.output : undefined;
  const error = part.state === "output-error" ? part.errorText : undefined;

  const running =
    part.state === "input-streaming" || part.state === "input-available";

  return (
    <details className="group rounded-lg border border-border bg-muted/30 transition-colors hover:bg-muted/50">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm">
        <ChevronRightIcon className="size-3.5 text-muted-foreground transition-transform group-open:rotate-90" />
        <WrenchIcon
          className={`size-3.5 text-muted-foreground ${running ? "animate-pulse" : ""}`}
        />
        <code className="font-medium font-mono text-foreground text-xs">
          {name}
        </code>
        <Badge
          className="ml-auto font-mono text-[10px] uppercase tracking-wide"
          variant={STATE_VARIANT[part.state]}
        >
          {STATE_LABEL[part.state]}
        </Badge>
      </summary>

      <div className="flex flex-col gap-3 border-border/60 border-t p-3 text-xs">
        {part.input === undefined ? null : (
          <div className="flex flex-col gap-1.5">
            <span className="font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
              Input
            </span>
            <pre className="overflow-x-auto rounded-md bg-background p-2 font-mono text-foreground text-xs">
              {formatJson(part.input)}
            </pre>
          </div>
        )}

        {error ? (
          <div className="flex flex-col gap-1.5">
            <span className="font-medium text-[10px] text-destructive uppercase tracking-wider">
              Error
            </span>
            <pre className="overflow-x-auto rounded-md bg-background p-2 font-mono text-destructive text-xs">
              {error}
            </pre>
          </div>
        ) : null}

        {output === undefined ? null : (
          <div className="flex flex-col gap-1.5">
            <span className="font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
              Output
            </span>
            <pre className="max-h-64 overflow-auto rounded-md bg-background p-2 font-mono text-foreground text-xs">
              {formatJson(output)}
            </pre>
          </div>
        )}
      </div>
    </details>
  );
};
