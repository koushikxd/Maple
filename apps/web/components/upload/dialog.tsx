"use client";

import { CloudUploadIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UploadCard } from "@/components/upload/card";

type UploadDialogProps = {
  /** Custom trigger; defaults to a primary "Upload" button. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Wraps the reducer-driven `UploadCard` in a modal so uploading stays reachable
 * once the workspace already has data (dashboard + header). The card itself is
 * unchanged — it owns its own state machine and toasts.
 */
export const UploadDialog = ({
  trigger,
  open,
  onOpenChange,
}: UploadDialogProps) => {
  const [localOpen, setLocalOpen] = useState(false);
  const resolvedOpen = open ?? localOpen;
  const setResolvedOpen = onOpenChange ?? setLocalOpen;

  return (
    <Dialog onOpenChange={setResolvedOpen} open={resolvedOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <CloudUploadIcon aria-hidden className="text-success" />
            Upload
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CloudUploadIcon aria-hidden className="size-5 text-success" />
            Upload Artifact
          </DialogTitle>
          <DialogDescription>
            Drop a k6 result file. Cruize parses it into a run.
          </DialogDescription>
        </DialogHeader>
        <UploadCard onSuccess={() => setResolvedOpen(false)} />
      </DialogContent>
    </Dialog>
  );
};
