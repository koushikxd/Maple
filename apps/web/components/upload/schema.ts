import { z } from "zod";

export const MAX_BYTES = 250 * 1024 * 1024;

export const ACCEPTED_EXTENSIONS = [".json", ".jsonl", ".jtl", ".log"] as const;

export const ACCEPT_ATTR = ACCEPTED_EXTENSIONS.join(",");

export type UploadFormat = (typeof ACCEPTED_EXTENSIONS)[number];

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
};

export const fileSchema = z
  .instanceof(File)
  .refine((file) => file.size > 0, "File is empty.")
  .refine((file) => file.size <= MAX_BYTES, "File exceeds 250 MB cap.")
  .refine(
    (file) =>
      (ACCEPTED_EXTENSIONS as readonly string[]).includes(
        extensionOf(file.name)
      ),
    `Unsupported format. Use ${ACCEPTED_EXTENSIONS.join(", ")}.`
  );

export type FileIssue = {
  message: string;
};

export const validateFile = (file: File): FileIssue | null => {
  const result = fileSchema.safeParse(file);
  if (result.success) {
    return null;
  }
  return { message: result.error.issues[0]?.message ?? "Invalid file." };
};
