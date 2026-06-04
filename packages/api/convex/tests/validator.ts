import type { ValidatorJSON } from "convex/values";

type Field = {
  fieldType: ValidatorJSON;
  optional: boolean;
};

type Fields = Record<string, Field>;

const isExportableFunction = (
  fn: unknown
): fn is { exportArgs: () => string } =>
  (typeof fn === "object" || typeof fn === "function") &&
  fn !== null &&
  "exportArgs" in fn &&
  typeof fn.exportArgs === "function";

export const getFunctionArgs = (fn: unknown): Fields => {
  if (!isExportableFunction(fn)) {
    throw new Error("function does not expose args validator");
  }

  const validator = JSON.parse(fn.exportArgs()) as ValidatorJSON;

  if (validator.type !== "object") {
    throw new Error("function args validator must be an object");
  }

  return validator.value;
};

export const assertMatches = (
  validator: ValidatorJSON,
  value: unknown,
  path = "value"
) => {
  if (validator.type === "any") {
    return;
  }

  if (validator.type === "null") {
    if (value !== null) {
      throw new Error(`${path} must be null`);
    }

    return;
  }

  if (validator.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${path} must be a finite number`);
    }

    return;
  }

  if (validator.type === "bigint") {
    if (typeof value !== "bigint") {
      throw new Error(`${path} must be a bigint`);
    }

    return;
  }

  if (validator.type === "boolean") {
    if (typeof value !== "boolean") {
      throw new Error(`${path} must be a boolean`);
    }

    return;
  }

  if (validator.type === "string" || validator.type === "id") {
    if (typeof value !== "string") {
      throw new Error(`${path} must be a string`);
    }

    return;
  }

  if (validator.type === "bytes") {
    if (!(value instanceof ArrayBuffer)) {
      throw new Error(`${path} must be bytes`);
    }

    return;
  }

  if (validator.type === "literal") {
    if (value !== validator.value) {
      throw new Error(
        `${path} must equal ${String(validator.value)}; received ${String(value)}`
      );
    }

    return;
  }

  if (validator.type === "array") {
    if (!Array.isArray(value)) {
      throw new Error(`${path} must be an array`);
    }

    value.forEach((item, index) => {
      assertMatches(validator.value, item, `${path}[${index}]`);
    });

    return;
  }

  if (validator.type === "record") {
    if (!isRecord(value)) {
      throw new Error(`${path} must be a record`);
    }

    for (const [key, item] of Object.entries(value)) {
      assertRecordKey(validator.keys, key, `${path}.${key}`);
      assertMatches(validator.values.fieldType, item, `${path}.${key}`);
    }

    return;
  }

  if (validator.type === "object") {
    assertObject(validator.value, value, path);

    return;
  }

  const errors: string[] = [];

  for (const member of validator.value) {
    try {
      assertMatches(member, value, path);

      return;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  throw new Error(`${path} did not match union: ${errors.join("; ")}`);
};

const assertObject = (fields: Fields, value: unknown, path: string) => {
  if (!isRecord(value)) {
    throw new Error(`${path} must be an object`);
  }

  const expected = new Set(Object.keys(fields));

  for (const key of Object.keys(value)) {
    if (!expected.has(key)) {
      throw new Error(`${path}.${key} is unexpected`);
    }
  }

  for (const [key, field] of Object.entries(fields)) {
    const child = value[key];

    if (child === undefined) {
      if (!field.optional) {
        throw new Error(`${path}.${key} is required`);
      }

      continue;
    }

    assertMatches(field.fieldType, child, `${path}.${key}`);
  }
};

const assertRecordKey = (
  validator: ValidatorJSON,
  value: string,
  path: string
) => {
  if (validator.type === "string" || validator.type === "id") {
    return;
  }

  if (validator.type === "literal") {
    if (value !== validator.value) {
      throw new Error(`${path} key must equal ${String(validator.value)}`);
    }

    return;
  }

  if (
    validator.type === "union" &&
    !validator.value.some((member) => {
      try {
        assertRecordKey(member, value, path);

        return true;
      } catch {
        return false;
      }
    })
  ) {
    throw new Error(`${path} key did not match union`);
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
