import type { CliErrorCode } from "./types";

const SECRET_PATTERN =
  /(bearer\s+)[^\s]+|("?(?:token|sessionToken|password|headerValue)"?\s*:\s*")[^"]+(")/gi;

export const redact = (value: string): string =>
  value.replace(
    SECRET_PATTERN,
    (_match, prefix: string, key: string, suffix: string) => {
      if (prefix) {
        return `${prefix}[redacted]`;
      }
      return `${key}[redacted]${suffix}`;
    }
  );

export const toError = (code: CliErrorCode, error: unknown) => ({
  code,
  message: redact(error instanceof Error ? error.message : String(error)),
});
