import { api } from "@workspace/api/api";
import type { Doc, Id, TableNames } from "@workspace/api/model";
import type { ValidatorJSON } from "convex/values";
import { describe, expect, expectTypeOf, it } from "vitest";
import { tables as authTables } from "@/auth/schema";
import { tables } from "@/tables/schema.table";

type Field = {
  fieldType: ValidatorJSON;
  optional: boolean;
};

type Fields = Record<string, Field>;

type ExportedTable = {
  documentType: ValidatorJSON;
  indexes: {
    indexDescriptor: string;
    fields: string[];
  }[];
  searchIndexes: {
    indexDescriptor: string;
    searchField: string;
    filterFields: string[];
  }[];
};

type ExportableTable = {
  export: () => ExportedTable;
};

type IndexContract = Record<
  keyof typeof tables,
  Record<string, readonly string[]>
>;

type AuthIndexContract = Record<
  keyof typeof authTables,
  Record<string, readonly string[]>
>;

const EXPECTED_TABLES = [
  "projects",
  "connections",
  "secrets",
  "artifacts",
  "extracts",
  "runs",
  "metrics",
  "series",
  "jobs",
  "reports",
  "findings",
  "steps",
] as const satisfies ReadonlyArray<keyof typeof tables>;

const EXPECTED_INDEXES = {
  projects: {
    by_userId: ["userId"],
    by_userId_slug: ["userId", "slug"],
  },
  connections: {
    by_projectId: ["projectId"],
  },
  secrets: {
    by_connectionId: ["connectionId"],
    by_projectId: ["projectId"],
  },
  artifacts: {
    by_projectId: ["projectId"],
    by_storageId: ["storageId"],
  },
  extracts: {
    by_artifactId_index: ["artifactId", "index"],
    by_projectId: ["projectId"],
  },
  runs: {
    by_artifactId: ["artifactId"],
    by_projectId_startedAt: ["projectId", "startedAt"],
  },
  metrics: {
    by_runId_kind: ["runId", "kind"],
  },
  series: {
    by_metricId_index: ["metricId", "index"],
    by_runId: ["runId"],
  },
  jobs: {
    by_projectId: ["projectId"],
  },
  reports: {
    by_projectId: ["projectId"],
    by_projectId_status: ["projectId", "status"],
    by_runId: ["runId"],
  },
  findings: {
    by_projectId_status_updatedAt: ["projectId", "status", "updatedAt"],
    by_reportId: ["reportId"],
    by_runId: ["runId"],
  },
  steps: {
    by_jobId_order: ["jobId", "order"],
  },
} as const satisfies IndexContract;

const EXPECTED_AUTH_INDEXES = {
  user: {
    email_name: ["email", "name"],
    name: ["name"],
    userId: ["userId"],
    username: ["username"],
    phoneNumber: ["phoneNumber"],
  },
  session: {
    expiresAt: ["expiresAt"],
    expiresAt_userId: ["expiresAt", "userId"],
    token: ["token"],
    userId: ["userId"],
  },
  account: {
    accountId: ["accountId"],
    accountId_providerId: ["accountId", "providerId"],
    providerId_userId: ["providerId", "userId"],
    userId: ["userId"],
  },
  verification: {
    expiresAt: ["expiresAt"],
    identifier: ["identifier"],
  },
  twoFactor: {
    userId: ["userId"],
  },
  oauthApplication: {
    clientId: ["clientId"],
    userId: ["userId"],
  },
  oauthAccessToken: {
    accessToken: ["accessToken"],
    refreshToken: ["refreshToken"],
    clientId: ["clientId"],
    userId: ["userId"],
  },
  oauthConsent: {
    clientId_userId: ["clientId", "userId"],
    userId: ["userId"],
  },
  jwks: {},
  rateLimit: {
    key: ["key"],
  },
} as const satisfies AuthIndexContract;

const exportTable = (name: keyof typeof tables) =>
  (tables[name] as unknown as ExportableTable).export();

const exportAuthTable = (name: keyof typeof authTables) =>
  (authTables[name] as unknown as ExportableTable).export();

const getFields = (table: keyof typeof tables) => {
  const document = exportTable(table).documentType;

  if (document.type !== "object") {
    throw new Error(`${table} must use an object validator`);
  }

  return document.value;
};

const getObjectFields = (validator: ValidatorJSON, message: string): Fields => {
  if (validator.type !== "object") {
    throw new Error(message);
  }

  return validator.value;
};

const getUnionMembers = (table: keyof typeof tables) => {
  const document = exportTable(table).documentType;

  if (document.type !== "union") {
    throw new Error(`${table} must use a union validator`);
  }

  return document.value;
};

const getLiteral = (validator: ValidatorJSON) => {
  if (validator.type !== "literal") {
    throw new Error("validator must be a literal");
  }

  return validator.value;
};

const getLiteralSet = (validator: ValidatorJSON) => {
  if (validator.type !== "union") {
    throw new Error("validator must be a union");
  }

  return validator.value.map((member) => getLiteral(member));
};

const getObjectFieldLiteralSet = (table: keyof typeof tables, field: string) =>
  getLiteralSet(getFields(table)[field].fieldType);

const getUnionObjectFieldLiterals = (
  validator: ValidatorJSON,
  field: string
) => {
  if (validator.type !== "union") {
    throw new Error("validator must be a union");
  }

  return validator.value.map((member) => {
    const fields = getObjectFields(member, "union member must be an object");

    return getLiteral(fields[field].fieldType);
  });
};

const getUnionFieldLiterals = (table: keyof typeof tables, field: string) =>
  getUnionMembers(table).map((member) => {
    const fields = getObjectFields(member, `${table} members must be objects`);

    return getLiteral(fields[field].fieldType);
  });

const getIndexes = (table: keyof typeof tables) =>
  Object.fromEntries(
    exportTable(table).indexes.map((index) => [
      index.indexDescriptor,
      index.fields,
    ])
  );

const getAuthIndexes = (table: keyof typeof authTables) =>
  Object.fromEntries(
    exportAuthTable(table).indexes.map((index) => [
      index.indexDescriptor,
      index.fields,
    ])
  );

const getAuthFields = (table: keyof typeof authTables) => {
  const document = exportAuthTable(table).documentType;

  if (document.type !== "object") {
    throw new Error(`${table} must use an object validator`);
  }

  return document.value;
};

const getIdTable = (validator: ValidatorJSON) => {
  if (validator.type !== "id") {
    throw new Error("validator must be an id");
  }

  return validator.tableName;
};

const getEvidenceContracts = (table: "reports" | "findings" | "steps") => {
  const field = getFields(table).evidence.fieldType;

  if (field.type !== "array" || field.value.type !== "union") {
    throw new Error(`${table}.evidence must be an array of refs`);
  }

  return field.value.value.map((member) => {
    const fields = getObjectFields(member, "evidence member must be an object");

    return {
      kind: getLiteral(fields.kind.fieldType),
      table: getIdTable(fields.id.fieldType),
      label: fields.label.fieldType.type,
      highlight: fields.highlight.optional,
      highlightKinds: getUnionObjectFieldLiterals(
        fields.highlight.fieldType,
        "kind"
      ).map((highlight) => {
        if (typeof highlight !== "string") {
          throw new Error("highlight kind must be a string literal");
        }

        return highlight;
      }),
    };
  });
};

describe("Convex schema contracts", () => {
  it("keeps the PS-1 product tables registered", () => {
    expect(Object.keys(tables)).toEqual(EXPECTED_TABLES);
    expect(Object.keys(tables)).not.toContain("users");
    expect(Object.keys(tables)).not.toContain("chunks");
    expect(Object.keys(tables)).not.toContain("monitors");
  });

  it("keeps documented indexes and query-order fields exact", () => {
    for (const table of EXPECTED_TABLES) {
      expect(getIndexes(table)).toEqual(EXPECTED_INDEXES[table]);
    }
  });

  it("keeps Better Auth user relationships indexed inside the component schema", () => {
    for (const table of Object.keys(
      authTables
    ) as (keyof typeof authTables)[]) {
      expect(getAuthIndexes(table)).toEqual(EXPECTED_AUTH_INDEXES[table]);
    }

    for (const table of ["session", "account", "twoFactor"] as const) {
      expect(getAuthFields(table).userId.fieldType).toEqual({
        type: "string",
      });
      expect(getAuthIndexes(table)).toHaveProperty("userId");
    }

    for (const table of [
      "oauthApplication",
      "oauthAccessToken",
      "oauthConsent",
    ] as const) {
      expect(getAuthFields(table).userId.fieldType).toMatchObject({
        type: "union",
        value: expect.arrayContaining([{ type: "string" }, { type: "null" }]),
      });
      expect(getAuthIndexes(table)).toHaveProperty("userId");
    }
  });

  it("keeps runs queryable by project and start time", () => {
    const fields = getFields("runs");

    expect(fields.projectId.fieldType).toEqual({
      type: "id",
      tableName: "projects",
    });
    expect(fields.source.fieldType).toMatchObject({
      type: "union",
      value: expect.arrayContaining([
        { type: "literal", value: "k6" },
        { type: "literal", value: "jmeter" },
        { type: "literal", value: "gatling" },
        { type: "literal", value: "prometheus" },
        { type: "literal", value: "otlp" },
      ]),
    });
    expect(fields.summary.optional).toBe(false);
    expect(fields.summary.fieldType).toMatchObject({
      type: "object",
      value: {
        durationMs: { fieldType: { type: "number" }, optional: false },
        requestCount: { fieldType: { type: "number" }, optional: false },
        errorRate: { fieldType: { type: "number" }, optional: false },
        p95: { fieldType: { type: "number" }, optional: true },
      },
    });
    expect(getObjectFieldLiteralSet("runs", "status")).toEqual([
      "processing",
      "ready",
      "failed",
    ]);
  });

  it("keeps project ownership on the Better Auth user id", () => {
    const fields = getFields("projects");

    expect(fields.userId.fieldType).toEqual({ type: "string" });
  });

  it("keeps metric stats discriminated by kind and unit", () => {
    const members = getUnionMembers("metrics");
    const contracts = members.map((member) => {
      expect(member.type).toBe("object");

      if (member.type !== "object") {
        throw new Error("metric member must use an object validator");
      }

      return {
        kind: getLiteral(member.value.kind.fieldType),
        unit: member.value.unit.fieldType,
        stats: member.value.stats.fieldType,
      };
    });

    expect(contracts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "latency",
          unit: { type: "literal", value: "ms" },
          stats: expect.objectContaining({ type: "object" }),
        }),
        expect.objectContaining({
          kind: "throughput",
          unit: { type: "literal", value: "req/s" },
          stats: expect.objectContaining({ type: "object" }),
        }),
        expect.objectContaining({
          kind: "errorRate",
          unit: { type: "literal", value: "ratio" },
          stats: expect.objectContaining({ type: "object" }),
        }),
        expect.objectContaining({
          kind: "infra",
          unit: expect.objectContaining({
            type: "union",
            value: expect.arrayContaining([
              { type: "literal", value: "percent" },
              { type: "literal", value: "bytes" },
              { type: "literal", value: "count" },
            ]),
          }),
          stats: expect.objectContaining({ type: "object" }),
        }),
      ])
    );
  });

  it("keeps documented status and value sets", () => {
    expect(getObjectFieldLiteralSet("connections", "kind")).toEqual([
      "upload",
      "prometheus",
      "otlp",
    ]);
    expect(getObjectFieldLiteralSet("connections", "status")).toEqual([
      "active",
      "disabled",
      "error",
    ]);
    expect(getObjectFieldLiteralSet("artifacts", "kind")).toEqual([
      "upload",
      "snapshot",
    ]);
    expect(getObjectFieldLiteralSet("artifacts", "status")).toEqual([
      "ready",
      "failed",
      "deleted",
    ]);
    expect(getObjectFieldLiteralSet("extracts", "kind")).toEqual([
      "text",
      "json",
      "log",
    ]);
    expect(getObjectFieldLiteralSet("reports", "status")).toEqual([
      "generating",
      "ready",
      "failed",
    ]);
    expect(getObjectFieldLiteralSet("reports", "verdict")).toEqual([
      "passed",
      "failed",
      "inconclusive",
    ]);
    expect(getObjectFieldLiteralSet("findings", "type")).toEqual([
      "regression",
      "anomaly",
      "correlation",
      "warning",
      "baseline",
      "ingest",
    ]);
    expect(getObjectFieldLiteralSet("findings", "severity")).toEqual([
      "low",
      "medium",
      "high",
      "critical",
    ]);
    expect(getObjectFieldLiteralSet("findings", "status")).toEqual([
      "open",
      "acknowledged",
      "resolved",
    ]);
    expect(getObjectFieldLiteralSet("jobs", "status")).toEqual([
      "queued",
      "running",
      "done",
      "failed",
    ]);
    expect(getObjectFieldLiteralSet("jobs", "kind")).toEqual(["report"]);
    expect(getObjectFieldLiteralSet("jobs", "step")).toEqual([
      "detect",
      "correlate",
      "review",
      "write",
    ]);
    expect(getObjectFieldLiteralSet("steps", "agent")).toEqual([
      "lead",
      "detector",
      "correlator",
      "skeptic",
    ]);
    expect(getObjectFieldLiteralSet("steps", "kind")).toEqual([
      "stage",
      "tool",
      "claim",
      "challenge",
      "note",
    ]);
    expect(getObjectFieldLiteralSet("steps", "status")).toEqual([
      "started",
      "succeeded",
      "failed",
    ]);
  });

  it("keeps secret auth shapes as a table-level discriminated union", () => {
    expect(getUnionFieldLiterals("secrets", "method")).toEqual([
      "bearer",
      "basic",
      "header",
    ]);

    for (const member of getUnionMembers("secrets")) {
      const fields = getObjectFields(member, "secret member must be an object");

      expect(getLiteralSet(fields.kind.fieldType)).toEqual([
        "prometheus",
        "otlp",
      ]);
      expect(getIdTable(fields.connectionId.fieldType)).toBe("connections");
      expect(fields.fingerprint.optional).toBe(true);
    }
  });

  it("keeps report, finding, and step evidence refs typed and bounded", () => {
    const expected = [
      { kind: "connection", table: "connections" },
      { kind: "metric", table: "metrics" },
      { kind: "artifact", table: "artifacts" },
      { kind: "extract", table: "extracts" },
      { kind: "step", table: "steps" },
      { kind: "run", table: "runs" },
      { kind: "report", table: "reports" },
    ];

    for (const table of ["reports", "findings", "steps"] as const) {
      const contracts = getEvidenceContracts(table);

      expect(
        contracts.map((contract) => ({
          kind: contract.kind,
          table: contract.table,
        }))
      ).toEqual(expected);
      expect(contracts.every((contract) => contract.label === "string")).toBe(
        true
      );
      expect(contracts.every((contract) => contract.highlight)).toBe(true);
      expect(contracts[0].highlightKinds).toEqual([
        "line",
        "time",
        "path",
        "text",
      ]);
    }
  });

  it("keeps search extracts scoped by project before text search", () => {
    const search = exportTable("extracts").searchIndexes.find(
      (index) => index.indexDescriptor === "search_text"
    );

    expect(search).toEqual({
      indexDescriptor: "search_text",
      searchField: "text",
      filterFields: ["projectId", "artifactId", "kind"],
    });
  });

  it("exposes generated API and model contracts through package exports", () => {
    expect(api.runs.listRecent).toBeDefined();
    expect(api.search).toBeDefined();

    type ExpectedTable =
      | "projects"
      | "connections"
      | "secrets"
      | "artifacts"
      | "extracts"
      | "runs"
      | "metrics"
      | "series"
      | "jobs"
      | "reports"
      | "findings"
      | "steps";

    expectTypeOf<TableNames>().toEqualTypeOf<ExpectedTable>();
    expectTypeOf<Doc<"reports">>().toMatchTypeOf<{
      projectId: Id<"projects">;
      runId: Id<"runs">;
      baselineIds: Id<"runs">[];
      status: "generating" | "ready" | "failed";
      evidence: {
        kind:
          | "connection"
          | "metric"
          | "artifact"
          | "extract"
          | "step"
          | "run"
          | "report";
        label: string;
      }[];
    }>();
  });
});
