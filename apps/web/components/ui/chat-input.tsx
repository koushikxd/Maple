import {
  ArrowUp,
  Check,
  ChevronDown,
  FileText,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import Image from "next/image";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|svg)$/i;

export const Icons = {
  Logo: (props: React.SVGProps<SVGSVGElement>) => (
    <svg
      role="presentation"
      viewBox="0 0 200 200"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <defs>
        <ellipse cx="100" cy="100" id="petal-pair" rx="90" ry="22" />
      </defs>
      <g fill="#D46B4F" fillRule="evenodd">
        <use href="#petal-pair" transform="rotate(0 100 100)" />
        <use href="#petal-pair" transform="rotate(45 100 100)" />
        <use href="#petal-pair" transform="rotate(90 100 100)" />
        <use href="#petal-pair" transform="rotate(135 100 100)" />
      </g>
    </svg>
  ),
  Plus,

  SelectArrow: ChevronDown,
  ArrowUp,
  X,
  FileText,
  Loader2,
  Check,
};

const formatFileSize = (bytes: number) => {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
};

export interface AttachedFile {
  content?: string;
  file: File;
  id: string;
  preview: string | null;
  type: string;
  uploadStatus: string;
}

export interface FilePreviewCardProps {
  file: AttachedFile;
  onRemove: (id: string) => void;
}

const FilePreviewCard: React.FC<FilePreviewCardProps> = ({
  file,
  onRemove,
}) => {
  const isImage = file.type.startsWith("image/") && file.preview;

  return (
    <div className="group fade-in-0 zoom-in-95 relative h-24 w-24 flex-shrink-0 animate-in overflow-hidden rounded-xl border border-border bg-muted transition-all hover:border-muted-foreground">
      {isImage ? (
        <div className="relative h-full w-full">
          <Image
            alt={file.file.name}
            className="h-full w-full object-cover"
            height={96}
            src={file.preview!}
            unoptimized
            width={96}
          />
          <div className="absolute inset-0 bg-black/20 transition-colors group-hover:bg-black/0" />
        </div>
      ) : (
        <div className="flex h-full w-full flex-col justify-between p-3">
          <div className="flex items-center gap-2">
            <div className="rounded bg-background p-1.5">
              <Icons.FileText className="h-4 w-4 text-muted-foreground" />
            </div>
            <span className="truncate font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
              {file.file.name.split(".").pop()}
            </span>
          </div>
          <div className="space-y-0.5">
            <p
              className="truncate font-medium text-foreground text-xs"
              title={file.file.name}
            >
              {file.file.name}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {formatFileSize(file.file.size)}
            </p>
          </div>
        </div>
      )}
      <button
        className="absolute top-1 right-1 rounded-full bg-black/50 p-1 text-white opacity-0 transition-opacity hover:bg-black/70 group-hover:opacity-100"
        onClick={() => onRemove(file.id)}
      >
        <Icons.X className="h-3 w-3" />
      </button>
      {file.uploadStatus === "uploading" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40">
          <Icons.Loader2 className="h-5 w-5 animate-spin text-white" />
        </div>
      )}
    </div>
  );
};

export interface PastedContentCardProps {
  content: {
    id: string;
    content: string;
    timestamp: Date;
  };
  onRemove: (id: string) => void;
}

const PastedContentCard: React.FC<PastedContentCardProps> = ({
  content,
  onRemove,
}) => (
  <div className="group fade-in-0 zoom-in-95 relative flex h-28 w-28 flex-shrink-0 animate-in flex-col justify-between overflow-hidden rounded-2xl border border-border bg-background p-3 shadow-sm">
    <div className="w-full overflow-hidden">
      <p className="line-clamp-4 select-none whitespace-pre-wrap break-words font-mono text-[10px] text-muted-foreground leading-[1.4]">
        {content.content}
      </p>
    </div>

    <div className="mt-2 flex w-full items-center justify-between">
      <div className="inline-flex items-center justify-center rounded border border-border bg-background px-1.5 py-[2px]">
        <span className="font-bold font-sans text-[9px] text-muted-foreground uppercase tracking-wider">
          PASTED
        </span>
      </div>
    </div>

    <button
      className="absolute top-2 right-2 rounded-full border border-border bg-background p-[3px] text-muted-foreground opacity-0 shadow-sm transition-colors hover:text-foreground group-hover:opacity-100"
      onClick={() => onRemove(content.id)}
    >
      <Icons.X className="h-2 w-2" />
    </button>
  </div>
);

export interface ChatInputProps {
  onSendMessage: (data: ChatMessageDraft) => void;
}

export type PastedContent = {
  id: string;
  content: string;
  timestamp: Date;
};

export type ChatMessageDraft = {
  message: string;
  files: AttachedFile[];
  pastedContent: PastedContent[];
};

export const ChatInput: React.FC<ChatInputProps> = ({ onSendMessage }) => {
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<AttachedFile[]>([]);
  const [pastedContent, setPastedContent] = useState<PastedContent[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<AttachedFile[]>([]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 384)}px`;
    }
  }, [message]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(
    () => () => {
      for (const file of filesRef.current) {
        if (file.preview) URL.revokeObjectURL(file.preview);
      }
    },
    []
  );

  const handleFiles = useCallback((newFilesList: FileList | File[]) => {
    const newFiles = Array.from(newFilesList).map((file) => {
      const isImage =
        file.type.startsWith("image/") || IMAGE_EXT_REGEX.test(file.name);
      return {
        id: crypto.randomUUID(),
        file,
        type: isImage
          ? "image/unknown"
          : file.type || "application/octet-stream",
        preview: isImage ? URL.createObjectURL(file) : null,
        uploadStatus: "pending",
      };
    });

    setFiles((prev) => [...prev, ...newFiles]);

    setMessage((prev) => {
      if (prev) return prev;
      if (newFiles.length === 1) {
        const f = newFiles[0];
        if (f?.type.startsWith("image/")) return "Analyzed image...";
        return "Analyzed document...";
      }
      return `Analyzed ${newFiles.length} files...`;
    });

    for (const f of newFiles) {
      setTimeout(
        () => {
          setFiles((prev) =>
            prev.map((p) =>
              p.id === f.id ? { ...p, uploadStatus: "complete" } : p
            )
          );
        },
        800 + Math.random() * 1000
      );
    }
  }, []);

  const handlePaste = (e: React.ClipboardEvent) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;
    const items = clipboardData.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item?.kind === "file") {
        const file = item?.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }

    if (pastedFiles.length > 0) {
      e.preventDefault();
      handleFiles(pastedFiles);
      return;
    }

    const text = clipboardData.getData("text");
    if (text.length > 300) {
      e.preventDefault();
      const snippet = {
        id: crypto.randomUUID(),
        content: text,
        timestamp: new Date(),
      };
      setPastedContent((prev) => [...prev, snippet]);

      if (!message) {
        setMessage("Analyzed pasted text...");
      }
    }
  };

  const handleSend = () => {
    if (!message.trim() && files.length === 0 && pastedContent.length === 0)
      return;
    onSendMessage({
      message,
      files,
      pastedContent,
    });
    for (const file of files) {
      if (file.preview) URL.revokeObjectURL(file.preview);
    }
    setMessage("");
    setFiles([]);
    setPastedContent([]);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const hasContent =
    message.trim() || files.length > 0 || pastedContent.length > 0;

  return (
    <div className="relative mx-auto w-full max-w-2xl font-sans transition-all duration-300">
      <div className="!box-content relative z-10 mx-2 flex cursor-text flex-col items-stretch rounded-2xl border border-border bg-background font-sans antialiased shadow-sm transition-all duration-200 focus-within:shadow-md hover:shadow-md md:mx-0">
        <div className="flex flex-col gap-2 px-3 pt-3 pb-2">
          {(files.length > 0 || pastedContent.length > 0) && (
            <div className="custom-scrollbar flex gap-3 overflow-x-auto px-1 pb-2">
              {pastedContent.map((content) => (
                <PastedContentCard
                  content={content}
                  key={content.id}
                  onRemove={(id) =>
                    setPastedContent((prev) => prev.filter((c) => c.id !== id))
                  }
                />
              ))}
              {files.map((file) => (
                <FilePreviewCard
                  file={file}
                  key={file.id}
                  onRemove={(id) => {
                    setFiles((prev) => {
                      const file = prev.find((f) => f.id === id);
                      if (file?.preview) URL.revokeObjectURL(file.preview);
                      return prev.filter((f) => f.id !== id);
                    });
                  }}
                />
              ))}
            </div>
          )}

          <div className="relative mb-1">
            <div className="custom-scrollbar max-h-96 min-h-[2.5rem] w-full overflow-y-auto break-words pl-1 font-sans transition-opacity duration-200">
              <textarea
                autoFocus
                className="block w-full resize-none overflow-hidden border-0 bg-transparent py-0 font-normal text-[16px] text-foreground leading-relaxed antialiased outline-none placeholder:text-muted-foreground focus:ring-0"
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder="How can I help you today?"
                ref={textareaRef}
                rows={1}
                style={{ minHeight: "1.5em" }}
                value={message}
              />
            </div>
          </div>

          <div className="flex w-full items-center gap-2">
            <div className="relative flex min-w-0 flex-1 shrink items-center gap-1">
              <button
                aria-label="Toggle menu"
                className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground active:scale-95"
                onClick={() => fileInputRef.current?.click()}
                type="button"
              >
                <Icons.Plus className="h-5 w-5" />
              </button>
            </div>

            <div className="flex min-w-0 flex-row items-center gap-1">
              <div>
                <button
                  aria-label="Send message"
                  className={`!rounded-xl !h-8 !w-8 relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors active:scale-95 ${hasContent ? "bg-primary text-primary-foreground shadow-md hover:bg-primary/90" : "cursor-default bg-primary/30 text-primary-foreground/60"}`}
                  disabled={!hasContent}
                  onClick={handleSend}
                  type="button"
                >
                  <Icons.ArrowUp className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <input
        className="hidden"
        multiple
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = "";
        }}
        ref={fileInputRef}
        type="file"
      />
    </div>
  );
};
