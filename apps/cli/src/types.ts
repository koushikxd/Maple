import type { FunctionReference } from "convex/server";
import type { Result } from "neverthrow";

export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };

export type Mode = "json" | "text";

export type Io = {
  readonly stdin: ReadableStream<Uint8Array>;
  readonly stdout: {
    readonly columns?: number;
    readonly isTTY?: boolean;
    write(value: string): void;
  };
  readonly stderr: {
    write(value: string): void;
  };
  readonly env: Record<string, string | undefined>;
  readonly argv: string[];
};

export type ErrorTarget = "stdout" | "stderr";

export type CliErrorCode =
  | "auth"
  | "config"
  | "input"
  | "network"
  | "server"
  | "usage";

export type CliError = {
  readonly code: CliErrorCode;
  readonly message: string;
};

export type CommandResult = {
  readonly title: string;
  readonly data: Json;
};

export type Progress = {
  step(label: string): void;
};

export type Outcome = Result<CommandResult, CliError>;

export type Args = {
  readonly json: boolean;
  readonly config?: string;
  readonly command: string[];
};

export type Session = {
  readonly sessionToken: string;
  readonly expiresAt: number;
};

export type Store = {
  readonly webUrl: string;
  readonly convexUrl: string;
  readonly session?: Session;
};

export type StoredToken = {
  readonly token: string;
  readonly expiresAt: number;
};

export type Paths = {
  readonly dir: string;
  readonly file: string;
};

export type CallKind = "query" | "mutation" | "action";

export type ApiCall = {
  readonly kind: CallKind;
  readonly ref: FunctionReference<"query" | "mutation" | "action", "public">;
  readonly args: Record<string, unknown>;
};

export type Client = {
  call(call: ApiCall): Promise<unknown>;
  upload(url: string, file: Blob, contentType: string): Promise<unknown>;
};

export type Deps = {
  readonly io: Io;
  readonly now: () => number;
  readonly random: () => string;
  readonly fetch: typeof fetch;
  readonly open: (url: string) => Promise<void>;
};
