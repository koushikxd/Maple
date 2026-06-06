// Probe Convex storage gzip behavior with a real signed download URL.
// Requires deployment credentials:
//   CONVEX_URL=... CONVEX_ADMIN_KEY=... pnpm tsx scripts/gzip-serving-probe.ts

import { gzipSync } from "node:zlib";
import { ConvexHttpClient } from "convex/browser";
import { type FunctionArgs, makeFunctionReference } from "convex/server";
import type { components } from "../packages/api/convex/_generated/api";
import { api } from "../packages/api/convex/_generated/api";
import type { Id } from "../packages/api/convex/_generated/dataModel";

type AdapterCreateArgs = FunctionArgs<typeof components.auth.adapter.create>;

const REQUIRED_ENV = ["CONVEX_URL", "CONVEX_ADMIN_KEY"] as const;
const GZIP_MAGIC = Buffer.from([0x1f, 0x8b]);
const adapterCreate = makeFunctionReference<
  "mutation",
  AdapterCreateArgs,
  unknown
>("adapter:create");

const getEnv = (key: (typeof REQUIRED_ENV)[number]) => {
  const value = process.env[key];

  if (value === undefined || value.trim().length === 0) {
    throw new Error(`${key} is required`);
  }

  return value;
};

const assertAuthId = (value: unknown, label: string) => {
  if (
    typeof value === "object" &&
    value !== null &&
    "_id" in value &&
    typeof value._id === "string"
  ) {
    return value._id;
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

const readJson = async (
  response: Response,
  label: string
): Promise<unknown> => {
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new Error(`${label} did not return JSON`);
  }
};

const createAuthUser = async (client: ConvexHttpClient, stamp: string) => {
  const now = Date.now();
  const userId = assertAuthId(
    await client.function(adapterCreate, "auth", {
      input: {
        model: "user",
        data: {
          name: "Gzip Probe",
          email: `gzip-probe-${stamp}@example.test`,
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
    } satisfies AdapterCreateArgs),
    "auth user create"
  );
  const sessionId = assertAuthId(
    await client.function(adapterCreate, "auth", {
      input: {
        model: "session",
        data: {
          expiresAt: now + 60 * 60 * 1000,
          token: `gzip-probe-${stamp}`,
          createdAt: now,
          updatedAt: now,
          ipAddress: null,
          userAgent: null,
          userId,
        },
      },
    } satisfies AdapterCreateArgs),
    "auth session create"
  );

  client.setAdminAuth(getEnv("CONVEX_ADMIN_KEY"), {
    issuer: "better-auth",
    subject: userId,
    sessionId,
  });

  return { sessionId, userId };
};

const uploadGzip = async (
  url: string,
  body: Buffer,
  contentType: string
): Promise<Id<"_storage">> => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": contentType },
    body: new Blob([Uint8Array.from(body)], { type: contentType }),
  });

  if (!response.ok) {
    throw new Error(`Convex storage upload failed with ${response.status}`);
  }

  return assertStorageId(await readJson(response, "Convex storage upload"));
};

const reportVerdict = (
  contentEncoding: string | null,
  leadingBytesAreGzip: boolean
) => {
  if (leadingBytesAreGzip) {
    console.log(
      "VERDICT: signed URL serves opaque gzip bytes (magic present). " +
        "Worker sniff fires and decodes. Q1 assumption holds."
    );
    if (contentEncoding?.toLowerCase() === "gzip") {
      console.log(
        "Content-Encoding: gzip is set but bytes are still gzip on the " +
          "wire. reqwest (gzip feature off) does not strip it, so this is safe. " +
          "keep reqwest's gzip feature off."
      );
    }
  } else {
    console.log(
      "VERDICT: signed URL serves already-inflated bytes (no gzip magic). " +
        "Convex inflated server-side; worker passes plaintext through. " +
        "Still correct, but the upload no longer saves transfer bytes. " +
        "store the blob under a content-type that suppresses inflation " +
        "(e.g. application/octet-stream) if compression matters."
    );
  }
};

const main = async () => {
  for (const key of REQUIRED_ENV) {
    getEnv(key);
  }

  const client = new ConvexHttpClient(getEnv("CONVEX_URL"), {
    logger: false,
  });
  const stamp = `${Date.now()}`;

  client.setAdminAuth(getEnv("CONVEX_ADMIN_KEY"));
  await createAuthUser(client, stamp);

  const raw = Buffer.from(
    '{"type":"Point","metric":"http_req_duration",' +
      '"data":{"time":"2026-05-27T00:00:00Z","value":123}}\n'
  );
  const gz = gzipSync(raw);

  const uploadUrl = await client.mutation(api.ingest.generateUploadUrl, {});
  const storageId = await uploadGzip(uploadUrl, gz, "application/octet-stream");

  const projectId = await client.mutation(api.projects.create, {
    name: `Gzip Probe ${stamp}`,
    slug: `gzip-probe-${stamp}`,
  });
  const connectionId = await client.mutation(api.connections.create, {
    projectId,
    kind: "upload",
    name: "Gzip Probe",
    config: { kind: "upload" },
  });
  const ingest = await client.action(api.ingest.upload, {
    projectId,
    connectionId,
    storageId,
    name: "gzip-probe.jsonl.gz",
  });
  const detail = await client.query(api.artifacts.get, {
    artifactId: ingest.artifactId,
  });

  if (!detail.url) {
    throw new Error("artifacts.get did not return a signed url");
  }

  const response = await fetch(detail.url, {
    headers: { "accept-encoding": "identity" },
  });

  if (!response.ok) {
    throw new Error(`signed URL download failed with ${response.status}`);
  }

  const contentEncoding = response.headers.get("content-encoding");
  const body = Buffer.from(await response.arrayBuffer());
  const leadingBytesAreGzip = body.subarray(0, 2).equals(GZIP_MAGIC);

  console.log("gzip-serving-probe: results");
  console.log("uploadedContentType=application/octet-stream");
  console.log(`uploadedBytes=${gz.length} (raw ${raw.length})`);
  console.log(`status=${response.status}`);
  console.log(`responseContentType=${response.headers.get("content-type")}`);
  console.log(`responseContentEncoding=${contentEncoding ?? "(none)"}`);
  console.log(
    `firstBytes=${body.subarray(0, 4).toString("hex")} gzipMagic=${leadingBytesAreGzip}`
  );
  console.log(`signedUrl=${detail.url}`);
  reportVerdict(contentEncoding, leadingBytesAreGzip);
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
