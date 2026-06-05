"use client";

import { ArrowUpIcon } from "lucide-react";
import { type DragEvent, useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { ACCEPT_ATTR } from "./schema";

type Props = { disabled?: boolean; onFile: (file: File) => void };

const CORNERS = ["tl", "tr", "bl", "br"] as const;
type Corner = (typeof CORNERS)[number];

const cornerClass: Record<Corner, string> = {
  tl: "top-3 left-3 border-t border-l rounded-tl",
  tr: "top-3 right-3 border-t border-r rounded-tr",
  bl: "bottom-3 left-3 border-b border-l rounded-bl",
  br: "bottom-3 right-3 border-b border-r rounded-br",
};

export const UploadZone = ({ disabled = false, onFile }: Props) => {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const dragCount = useRef(0);
  const [over, setOver] = useState(false);

  const onDragEnter = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    dragCount.current += 1;
    setOver(true);
  };

  const onDragLeave = () => {
    dragCount.current -= 1;
    if (dragCount.current === 0) setOver(false);
  };

  const onDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    dragCount.current = 0;
    setOver(false);
    if (disabled) return;
    const file = e.dataTransfer.files.item(0);
    if (file) onFile(file);
  };

  return (
    <button
      aria-controls={id}
      className={cn(
        "group relative flex w-full flex-col items-center justify-center gap-7 rounded-2xl border px-12 py-20 text-center",
        "bg-card transition-all duration-300",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        over ? "border-primary/40" : "border-border/70 hover:border-border",
        disabled && "pointer-events-none opacity-40"
      )}
      disabled={disabled}
      onClick={() => !disabled && ref.current?.click()}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      style={{
        backgroundImage: over
          ? "radial-gradient(ellipse 85% 60% at 50% 50%, oklch(0.448 0.119 151.328 / 0.14) 0%, transparent 100%)"
          : "radial-gradient(circle, oklch(1 0 0 / 0.035) 1px, transparent 1px)",
        backgroundSize: over ? "auto" : "22px 22px",
      }}
      type="button"
    >
      {CORNERS.map((pos) => (
        <span
          className={cn(
            "pointer-events-none absolute h-5 w-5 transition-colors duration-300",
            cornerClass[pos],
            over
              ? "border-primary/70"
              : "border-muted-foreground/20 group-hover:border-muted-foreground/35"
          )}
          key={pos}
        />
      ))}

      <span
        className={cn(
          "flex size-10 items-center justify-center rounded-xl border transition-all duration-300",
          over
            ? "border-primary/40 bg-primary/15 text-primary"
            : "border-border bg-background text-muted-foreground group-hover:border-border/80 group-hover:text-foreground"
        )}
        style={
          over
            ? { boxShadow: "0 0 24px oklch(0.448 0.119 151.328 / 0.25)" }
            : undefined
        }
      >
        <ArrowUpIcon
          aria-hidden
          className={cn(
            "size-4 transition-transform duration-300",
            over && "-translate-y-0.5"
          )}
        />
      </span>

      <div className="space-y-2">
        <p
          className={cn(
            "font-medium text-sm transition-colors duration-200",
            over
              ? "text-foreground"
              : "text-foreground/80 group-hover:text-foreground"
          )}
        >
          Drop to analyze
        </p>
        <p className="text-muted-foreground text-xs leading-relaxed">
          k6, JMeter, or Gatling result file
        </p>
      </div>

      <div className="flex items-center gap-2 text-muted-foreground/40">
        <span className="font-mono text-[10px]">.json</span>
        <span className="text-[8px]">·</span>
        <span className="font-mono text-[10px]">.jtl</span>
        <span className="text-[8px]">·</span>
        <span className="font-mono text-[10px]">.log</span>
        <span className="mx-0.5 text-[8px]">·</span>
        <span className="text-[10px]">250 MB</span>
      </div>

      <input
        accept={ACCEPT_ATTR}
        className="sr-only"
        id={id}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
        ref={ref}
        type="file"
      />
    </button>
  );
};
