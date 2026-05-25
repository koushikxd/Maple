import type { ValidatorJSON } from "convex/values";
import { describe, expect, it } from "vitest";
import { readFixture } from "../../tests/support/fixture";
import { latencyRegressionReport } from "../fixtures/report.fixture";
import { type IngestOutput, persist } from "../ingest";
import { assertIngestOutput } from "../report/ingest.report";
import { complete } from "../reports";

type Field = {
  fieldType: ValidatorJSON;
  optional: boolean;
};

type Fields = Record<string, Field>;

type ExportableFunction = {
  exportArgs: () => string;
};

type WorkerSuccess = {
  ok: true;
  data: unknown;
};

const getFunctionArgs = (fn: ExportableFunction): Fields => {
  const validator = JSON.parse(fn.exportArgs()) as ValidatorJSON;

  if (validator.type !== "object") {
    throw new Error("function args validator must be an object");
  }

  return validator.value;
};

const assertMatches = (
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

const clone = <T>(value: T): T => structuredClone(value);

describe("contract E2E boundary validators", () => {
  it("accepts Rust ingest worker fixtures through the Convex ingest args validator", () => {
    const args = getFunctionArgs(persist as unknown as ExportableFunction);
    const output = readFixture("worker/normalized-run.json");
    const k6 = readFixture<WorkerSuccess>(
      "worker/ingest-k6-captured-response.json"
    );

    assertMatches(args.result.fieldType, {
      ok: true,
      output,
    });
    assertMatches(args.result.fieldType, {
      ok: true,
      output: k6.data,
    });
    assertMatches(args.result.fieldType, {
      ok: false,
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
        detail: "K6: line 1: expected value",
      },
    });
  });

  it("rejects ingest drift at the Convex ingest args validator", () => {
    const args = getFunctionArgs(persist as unknown as ExportableFunction);
    const output = readFixture<IngestOutput>("worker/normalized-run.json");
    const wrongMetricKind = clone(output);
    const unboundedExtract = clone(output);
    const metrics = wrongMetricKind.metrics as unknown as { kind: string }[];

    if (metrics[0] === undefined) {
      throw new Error("fixture must include at least one metric");
    }

    metrics[0].kind = "error_rate";
    unboundedExtract.extracts.push(
      ...Array.from({ length: 9 }, (_, index) => ({
        kind: "json" as const,
        text: `extra ${index}`,
        index: index + 100,
      }))
    );

    expect(() =>
      assertMatches(args.result.fieldType, {
        ok: true,
        output: wrongMetricKind,
      })
    ).toThrow("error_rate");
    expect(() =>
      assertMatches(args.result.fieldType, {
        ok: true,
        output: unboundedExtract,
      })
    ).not.toThrow();
    expect(() => assertIngestOutput(unboundedExtract)).toThrow("8 items");
  });

  it("accepts report persistence fixtures through the Convex report args validator", () => {
    const args = getFunctionArgs(complete as unknown as ExportableFunction);

    assertMatches(args.result.fieldType, latencyRegressionReport);
  });

  it("rejects report drift at the Convex report args validator", () => {
    const args = getFunctionArgs(complete as unknown as ExportableFunction);
    const unsupportedVerdict = {
      ...latencyRegressionReport,
      verdict: "warning",
    };
    const missingEvidenceLabel = {
      ...latencyRegressionReport,
      evidence: [
        {
          kind: "run",
          id: "runs:candidate",
        },
      ],
    };

    expect(() =>
      assertMatches(args.result.fieldType, unsupportedVerdict)
    ).toThrow("warning");
    expect(() =>
      assertMatches(args.result.fieldType, missingEvidenceLabel)
    ).toThrow("label");
  });
});
