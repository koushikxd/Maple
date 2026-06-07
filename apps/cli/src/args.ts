import { err, ok, type Result } from "neverthrow";
import type { Args, CliError } from "./types";

const takeValue = (
  value: string | undefined,
  name: string
): Result<string, CliError> =>
  value === undefined
    ? err({ code: "usage", message: `Missing value for ${name}.` })
    : ok(value);

export const parseArgs = (argv: readonly string[]): Result<Args, CliError> => {
  const command: string[] = [];
  let json = false;
  let config: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const part = argv[index];
    if (part === undefined) {
      continue;
    }
    if (part === "--json") {
      json = true;
      continue;
    }
    if (part === "--config") {
      const result = takeValue(argv[index + 1], "--config");
      if (result.isErr()) {
        return err(result.error);
      }
      config = result.value;
      index += 1;
      continue;
    }
    command.push(part);
  }

  return ok({ json, ...(config === undefined ? {} : { config }), command });
};

export const getFlag = (
  parts: readonly string[],
  name: string
): string | undefined => {
  const index = parts.indexOf(name);
  const value = parts[index + 1];
  return index === -1 || value?.startsWith("--") ? undefined : value;
};

export const hasFlag = (parts: readonly string[], name: string): boolean =>
  parts.includes(name);

export const getRequired = (
  parts: readonly string[],
  name: string
): Result<string, CliError> => {
  const value = getFlag(parts, name);
  return value === undefined
    ? err({ code: "usage", message: `Missing required ${name}.` })
    : ok(value);
};

export const getNumber = (
  parts: readonly string[],
  name: string
): Result<number | undefined, CliError> => {
  const value = getFlag(parts, name);
  if (value === undefined) {
    return ok(undefined);
  }
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? ok(parsed)
    : err({ code: "usage", message: `${name} must be a number.` });
};

export const getJson = (
  parts: readonly string[],
  name: string
): Result<Record<string, unknown>, CliError> => {
  const value = getFlag(parts, name);
  if (value === undefined) {
    return ok({});
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return ok(parsed as Record<string, unknown>);
    }
    return err({ code: "usage", message: `${name} must be a JSON object.` });
  } catch {
    return err({ code: "usage", message: `${name} must be valid JSON.` });
  }
};
