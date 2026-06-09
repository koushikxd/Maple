"use client";

import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type DeleteDialogProps = {
  title: string;
  description: string;
  label: string;
  success: string;
  disabled?: boolean;
  onDelete: () => Promise<void>;
};

export const DeleteDialog = ({
  title,
  description,
  label,
  success,
  disabled = false,
  onDelete,
}: DeleteDialogProps) => {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const confirm = async () => {
    if (deleting) {
      return;
    }

    setDeleting(true);
    try {
      await onDelete();
      toast.success(success);
      setOpen(false);
    } catch (cause) {
      toast.error("Delete failed", {
        description:
          cause instanceof Error ? cause.message : "Could not delete.",
      });
      throw cause;
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AlertDialog onOpenChange={setOpen} open={open}>
      <AlertDialogTrigger asChild>
        <Button
          aria-label={label}
          disabled={disabled}
          onClick={(event) => event.stopPropagation()}
          size="icon-sm"
          variant="ghost"
        >
          <Trash2Icon aria-hidden className="text-destructive" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <Trash2Icon aria-hidden />
          </AlertDialogMedia>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              confirm().catch(() => undefined);
            }}
            variant="destructive"
          >
            {deleting ? <Spinner /> : <Trash2Icon aria-hidden />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
