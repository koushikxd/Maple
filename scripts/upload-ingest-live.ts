import { readFile } from "node:fs/promises";
import { ConvexHttpClient } from "convex/browser";
import {
  makeFunctionReference,
  type UserIdentityAttributes,
} from "convex/server";
import { api } from "../packages/api/convex/_generated/api";
import type { Id } from "../packages/api/convex/_generated/dataModel";

type AdminClient = ConvexHttpClient & {
  function: (
    reference: unknown,
    componentPath: string | undefined,
    args: unknown
  ) => Promise<unknown>;
  setAdminAuth: (token: string, identity?: UserIdentityAttributes) => void;
};

type AuthDoc = {
  _id: string;
};

const ROOT = new URL("..", import.meta.url).pathname;
const REQUIRED_ENV = [
  "CONVEX_URL",
  "CONVEX_ADMIN_KEY",
  "CRUIZE_WORKER_URL",
] as const;
const adapterCreate = makeFunctionReference("adapter:create");

const getEnv = (key: (typeof REQUIRED_ENV)[number]) => {
  const value = process.env[key];

  if (value === undefined || value.trim().length === 0) {
    throw new Error(`${key} is required`);
  }

  return value;
};

const assertAuthDoc = (value: unknown, label: string): AuthDoc => {
  if (typeof value === "object" && value !== null && "_id" in value) {
    const id = value._id;

    if (typeof id === "string") {
      return { _id: id };
    }
  }

  throw new Error(`${label} did not return an auth document`);
};

const assertStorageId = (value: unknown): Id<"_storage"> => {
  if (
    typeof value !== "object" ||
    value === null ||
    !("storageId" in value) ||
    typeof value.storageId !== "string"
  ) {
    throw new Error("Convex storage upload did not return storageId");
  }

  return value.storageId as Id<"_storage">;
};

const createAuthUser = async (client: AdminClient, stamp: string) => {
  const now = Date.now();
  const user = assertAuthDoc(
    await client.function(adapterCreate, "auth", {
      input: {
        model: "user",
        data: {
          name: "Upload E2E",
          email: `upload-e2e-${stamp}@example.test`,
          emailVerified: true,
          image: null,
          createdAt: now,
          updatedAt: now,
          twoFactorEnabled: null,
          isAnonymous: null,
          username: null,
          displayUsername: null,
          phoneNumber: null,
          phoneNumberVerified: null,
          userId: null,
        },
      },
    }),
    "auth user create"
  );
  const session = assertAuthDoc(
    await client.function(adapterCreate, "auth", {
      input: {
        model: "session",
        data: {
          expiresAt: now + 60 * 60 * 1000,
          token: `upload-e2e-${stamp}`,
          createdAt: now,
          updatedAt: now,
          ipAddress: null,
          userAgent: null,
          userId: user._id,
        },
      },
    }),
    "auth session create"
  );

  client.setAdminAuth(getEnv("CONVEX_ADMIN_KEY"), {
    issuer: "better-auth",
    subject: user._id,
    sessionId: session._id,
  });

  return { session, user };
};

const uploadFixture = async (
  url: string,
  fixture: Buffer
): Promise<Id<"_storage">> => {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/jsonl",
    },
    body: fixture,
  });

  if (!response.ok) {
    throw new Error(`Convex storage upload failed with ${response.status}`);
  }

  return assertStorageId((await response.json()) as unknown);
};

const main = async () => {
  for (const key of REQUIRED_ENV) {
    getEnv(key);
  }

  const client = new ConvexHttpClient(getEnv("CONVEX_URL"), {
    logger: false,
  }) as AdminClient;
  const adminKey = getEnv("CONVEX_ADMIN_KEY");
  const stamp = `${Date.now()}`;
  const fixture = await readFile(
    new URL(
      "../crates/ingest/fixtures/captured/k6-baseline.jsonl",
      import.meta.url
    )
  );

  client.setAdminAuth(adminKey);

  const auth = await createAuthUser(client, stamp);
  const projectId = await client.mutation(api.projects.create, {
    name: `Upload E2E ${stamp}`,
    slug: `upload-e2e-${stamp}`,
  });
  const connectionId = await client.mutation(api.connections.create, {
    projectId,
    kind: "upload",
    name: "Upload E2E",
    config: {
      kind: "upload",
    },
  });
  const uploadUrl = await client.mutation(api.ingest.generateUploadUrl, {});
  const storageId = await uploadFixture(uploadUrl, fixture);
  const ingest = await client.action(api.ingest.upload, {
    projectId,
    connectionId,
    storageId,
    name: "k6-baseline.jsonl",
  });

  if (ingest.runId === null) {
    throw new Error("live upload ingest did not persist a run");
  }

  const project = await client.query(api.projects.get, { projectId });
  const run = await client.query(api.runs.get, { runId: ingest.runId });
  const artifact = await client.query(api.artifacts.get, {
    artifactId: ingest.artifactId,
  });
  const searchRun = await client.query(api.search.getRun, {
    projectId,
    runId: ingest.runId,
  });
  const source = await client.query(api.search.readArtifact, {
    projectId,
    artifactId: ingest.artifactId,
    limit: 5,
  });

  if (run.metrics.length === 0 || source.extracts.length === 0) {
    throw new Error("live upload ingest did not expose persisted evidence");
  }

  console.log("upload-live: complete");
  console.log(`projectId=${project._id}`);
  console.log(`connectionId=${connectionId}`);
  console.log(`artifactId=${artifact.artifact._id}`);
  console.log(`runId=${run.run._id}`);
  console.log(`metricCount=${run.metrics.length}`);
  console.log(`extractCount=${source.extracts.length}`);
  console.log(`requestCount=${searchRun.run.summary.requestCount}`);
  console.log(`authUserId=${auth.user._id}`);
  console.log(`authSessionId=${auth.session._id}`);
  console.log(`repo=${ROOT}`);
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
