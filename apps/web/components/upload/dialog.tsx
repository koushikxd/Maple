"use client";

import { UploadIcon } from "lucide-react";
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
};

/**
 * Wraps the reducer-driven `UploadCard` in a modal so uploading stays reachable
 * once the workspace already has data (dashboard + header). The card itself is
 * unchanged — it owns its own state machine and toasts.
 */
export const UploadDialog = ({ trigger }: UploadDialogProps) => {
  const [open, setOpen] = useState(false);

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <UploadIcon aria-hidden />
            Upload
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload artifact</DialogTitle>
          <DialogDescription>
            Drop a k6 result file. Cruize parses it into a run.
          </DialogDescription>
        </DialogHeader>
        <UploadCard onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
};
