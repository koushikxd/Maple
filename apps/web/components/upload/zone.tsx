"use client";

import { UploadCloudIcon } from "lucide-react";
import { type DragEvent, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { ACCEPT_ATTR } from "./schema";

type UploadZoneProps = {
  disabled?: boolean;
  onFile: (file: File) => void;
};

export const UploadZone = ({ disabled = false, onFile }: UploadZoneProps) => {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const open = () => {
    if (disabled) {
      return;
    }
    inputRef.current?.click();
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setOver(false);
    if (disabled) {
      return;
    }
    const file = event.dataTransfer.files.item(0);
    if (file) {
      onFile(file);
    }
  };

  return (
    <button
      aria-controls={inputId}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed bg-muted/30 px-6 py-10 text-center transition-colors",
        "hover:cursor-pointer hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        over && "border-primary bg-primary/5",
        disabled && "cursor-not-allowed opacity-60 hover:cursor-not-allowed"
      )}
      data-slot="upload-zone"
      disabled={disabled}
      onClick={open}
      onDragLeave={() => setOver(false)}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDrop={handleDrop}
      type="button"
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <UploadCloudIcon aria-hidden className="size-5" />
      </span>
      <div className="grid gap-1">
        <span className="font-heading font-medium text-sm">
          Drop a performance artifact
        </span>
        <span className="text-muted-foreground text-xs">
          or click to browse — k6 JSON, JMeter JTL, Gatling log
        </span>
      </div>
      <span className="-mt-1 font-medium text-muted-foreground/80 text-xs">
        Max size: 250 MB
      </span>
      <Button asChild size="sm" variant="secondary">
        <span>Choose file</span>
      </Button>
      <input
        accept={ACCEPT_ATTR}
        className="sr-only"
        id={inputId}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onFile(file);
          }
          event.target.value = "";
        }}
        ref={inputRef}
        type="file"
      />
    </button>
  );
};
