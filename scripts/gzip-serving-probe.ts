// Q1 probe: how does Convex storage serve a stored .gz blob on the wire?
//
// The worker decides whether to inflate by sniffing the first bytes (gzip magic
// 0x1f 0x8b), NOT the Content-Encoding header, and reqwest is built without its
// `gzip` feature so it never transparently inflates. From-repo analysis says the
// sniff is correct for every plausible Convex behavior. This script is the one
// genuinely-external check that analysis cannot settle: it PUTs a gzipped blob
// to a REAL deployment, GETs the signed download URL with a raw fetch (the same
// URL the worker fetches), and prints what actually comes back — Content-Encoding
// and the leading bytes. Read the verdict it prints.
//
// Requires a real deployment:
//   CONVEX_URL=... CONVEX_ADMIN_KEY=... pnpm tsx scripts/gzip-serving-probe.ts
// Not a CI gate — it needs deployment credentials and external storage.

import { gzipSync } from "node:zlib";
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

type AuthDoc = { _id: string };

const REQUIRED_ENV = ["CONVEX_URL", "CONVEX_ADMIN_KEY"] as const;
const GZIP_MAGIC = Buffer.from([0x1f, 0x8b]);
const adapterCreate = makeFunctionReference("adapter:create");

const getEnv = (key: (typeof REQUIRED_ENV)[number]) => {
  const value = process.env[key];

  if (value === undefined || value.trim().length === 0) {
    throw new Error(`${key} is required`);
  }

  return value;
};

const assertAuthDoc = (value: unknown, label: string): AuthDoc => {
  if (
    typeof value === "object" &&
    value !== null &&
    "_id" in value &&
    typeof value._id === "string"
  ) {
    return { _id: value._id };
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

// Mirrors upload-ingest-live.ts: admin-impersonate a user so authed mutations
// (project/connection create) and the signed-url query pass authorization.
const createAuthUser = async (client: AdminClient, stamp: string) => {
  const now = Date.now();
  const user = assertAuthDoc(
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
    }),
    "auth user create"
  );
  const session = assertAuthDoc(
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

const uploadGzip = async (
  url: string,
  body: Buffer,
  contentType: string
): Promise<Id<"_storage">> => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });

  if (!response.ok) {
    throw new Error(`Convex storage upload failed with ${response.status}`);
  }

  return assertStorageId((await response.json()) as unknown);
};

const reportVerdict = (
  contentEncoding: string | null,
  leadingBytesAreGzip: boolean
) => {
  // The worker sniffs content, not the header, so the load-bearing question is:
  // are the first bytes on the wire still gzip magic? If yes, the worker decodes
  // correctly regardless of any Content-Encoding header. If the bytes arrive
  // already inflated, Convex inflated server-side and the worker passes the
  // plaintext through — also correct. The only break would be inflated bytes
  // PLUS a missing magic — which still passes through as plaintext, so the sniff
  // is robust either way. This print exists to confirm the wire reality matches
  // that reasoning rather than to gate on the header.
  if (leadingBytesAreGzip) {
    console.log(
      "VERDICT: signed URL serves opaque gzip bytes (magic present). " +
        "Worker sniff fires and decodes. Q1 assumption holds."
    );
    if (contentEncoding?.toLowerCase() === "gzip") {
      console.log(
        "NOTE: Content-Encoding: gzip is set but bytes are still gzip on the " +
          "wire. reqwest (gzip feature off) does not strip it, so this is safe. " +
          "If a future client enables transparent gzip, it WOULD double-handle — " +
          "keep reqwest's gzip feature off."
      );
    }
  } else {
    console.log(
      "VERDICT: signed URL serves already-inflated bytes (no gzip magic). " +
        "Convex inflated server-side; worker passes plaintext through. " +
        "Still correct, but the upload no longer saves transfer bytes — " +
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
  }) as AdminClient;
  const stamp = `${Date.now()}`;

  client.setAdminAuth(getEnv("CONVEX_ADMIN_KEY"));
  await createAuthUser(client, stamp);

  const raw = Buffer.from(
    '{"type":"Point","metric":"http_req_duration",' +
      '"data":{"time":"2026-05-27T00:00:00Z","value":123}}\n'
  );
  const gz = gzipSync(raw);

  // Store under application/octet-stream first: this is the content-type the
  // worker contract assumes (opaque blob, worker controls decode). If that
  // serves gzip-on-the-wire, the assumption holds for the real upload path.
  const uploadUrl = await client.mutation(api.ingest.generateUploadUrl, {});
  const storageId = await uploadGzip(uploadUrl, gz, "application/octet-stream");

  // Run the real upload action to persist an artifact: there is no public
  // artifacts.create, and ingest.upload is the actual path that hands the worker
  // getUrl(storageId). If Convex inflates server-side the worker's content sniff
  // passes the plaintext through, so this still completes and yields an
  // artifactId whose signed URL we then inspect directly below.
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

  // Raw GET of the signed URL WITHOUT letting fetch auto-decompress: inspect the
  // wire bytes and headers exactly as the worker's reqwest client would see them.
  const response = await fetch(detail.url, {
    headers: { "accept-encoding": "identity" },
  });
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
