"use client";

import { FileIcon, FileJsonIcon, FileTextIcon } from "lucide-react";
import { type DragEvent, useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { ACCEPT_ATTR } from "./schema";

type Props = { disabled?: boolean; onFile: (file: File) => void };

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
        "group relative flex w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl px-12 py-20 text-center",
        "bg-card transition-all duration-500",
        "focus-visible:outline-none",
        disabled && "pointer-events-none opacity-40",
        over ? "bg-success/5" : "hover:bg-success/5"
      )}
      disabled={disabled}
      onClick={() => !disabled && ref.current?.click()}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      type="button"
    >
      {/* Animated SVG Border */}
      <svg
        className="pointer-events-none absolute inset-0 size-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect
          className={cn(
            "transition-all duration-500 ease-out",
            over
              ? "stroke-[2px] stroke-success [stroke-dasharray:12_12]"
              : "stroke-success [stroke-dasharray:6_6] group-hover:stroke-[2px] group-hover:stroke-success group-hover:[stroke-dasharray:12_12]"
          )}
          fill="none"
          height="calc(100% - 2px)"
          rx="15"
          width="calc(100% - 2px)"
          x="1"
          y="1"
        />
      </svg>

      {/* Aura rings & Files */}
      <div className="relative mb-6 flex h-32 w-32 translate-y-[12px] items-center justify-center [perspective:400px] [transform-style:preserve-3d]">
        {/* Ring 1 */}
        <div
          className={cn(
            "absolute inset-0 rounded-full bg-success/20 opacity-0 transition-all duration-700 ease-out",
            over && "animate-ping opacity-100"
          )}
          style={{ animationDuration: "2s" }}
        />
        {/* Ring 2 */}
        <div
          className={cn(
            "absolute -inset-4 rounded-full bg-success/10 opacity-0 transition-all delay-150 duration-1000 ease-out",
            over && "animate-ping opacity-100"
          )}
          style={{ animationDuration: "2.5s" }}
        />

        {/* Animated Files */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center [transform-style:preserve-3d]">
          <FileJsonIcon
            className={cn(
              "absolute transition-all duration-600 ease-[cubic-bezier(0.34,1.25,0.64,1)]",
              over
                ? "-translate-x-[56px] -translate-y-[20px] -rotate-12 scale-105 text-success opacity-100"
                : "translate-x-0 translate-y-0 rotate-0 scale-95 text-muted-foreground/60 opacity-0 group-hover:-translate-x-[56px] group-hover:-translate-y-[20px] group-hover:-rotate-12 group-hover:scale-105 group-hover:text-success group-hover:opacity-100"
            )}
            size={64}
            strokeWidth={1.5}
          />
          <FileIcon
            className={cn(
              "absolute transition-all duration-600 ease-[cubic-bezier(0.34,1.25,0.64,1)]",
              over
                ? "translate-x-[56px] -translate-y-[20px] rotate-12 scale-105 text-success opacity-100"
                : "translate-x-0 translate-y-0 rotate-0 scale-95 text-muted-foreground/60 opacity-0 group-hover:translate-x-[56px] group-hover:-translate-y-[20px] group-hover:rotate-12 group-hover:scale-105 group-hover:text-success group-hover:opacity-100"
            )}
            size={64}
            strokeWidth={1.5}
          />
          <FileTextIcon
            className={cn(
              "absolute z-10 transition-all duration-600 ease-[cubic-bezier(0.34,1.25,0.64,1)]",
              over
                ? "-translate-y-[40px] scale-110 text-success"
                : "translate-y-0 scale-100 text-muted-foreground/80 group-hover:-translate-y-[40px] group-hover:scale-110 group-hover:text-success"
            )}
            size={72}
            strokeWidth={1.5}
          />
        </div>
      </div>

      {/* Dynamic Text */}
      <div className="relative mb-2 flex h-14 w-full flex-col items-center justify-center overflow-visible">
        {/* Drag-over text */}
        <p
          className={cn(
            "absolute font-semibold text-lg text-success transition-all duration-500 ease-out",
            over
              ? "pointer-events-auto translate-y-0 opacity-100"
              : "pointer-events-none translate-y-4 opacity-0"
          )}
        >
          Release to upload!
        </p>

        {/* Idle text */}
        <div
          className={cn(
            "flex flex-col items-center space-y-1 transition-all duration-500 ease-out",
            over
              ? "pointer-events-none -translate-y-4 opacity-0"
              : "translate-y-0 opacity-100"
          )}
        >
          <p className="font-medium text-foreground/80 text-sm transition-colors duration-200 group-hover:text-foreground">
            Click or drag and drop the files
          </p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            k6, JMeter, or Gatling result file
          </p>
        </div>
      </div>

      {/* Accepted Types */}
      <div
        className={cn(
          "flex items-center gap-2 text-muted-foreground transition-all duration-500",
          over ? "translate-y-2 opacity-0" : "translate-y-0 opacity-100"
        )}
      >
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
