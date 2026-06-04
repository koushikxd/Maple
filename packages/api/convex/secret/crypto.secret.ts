"use node";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { type Infer, v } from "convex/values";
import { err, fromThrowable, ok, type Result } from "neverthrow";
import { internalAction } from "@/_generated/server";

const KEY_ENV = "CRUIZE_SECRET_KEY";
const CIPHER = "aes-256-gcm";
const VERSION = "v1";

const secretCredential = v.union(
  v.object({
    method: v.literal("bearer"),
    token: v.string(),
  }),
  v.object({
    method: v.literal("basic"),
    username: v.string(),
    password: v.string(),
  }),
  v.object({
    method: v.literal("header"),
    headerName: v.string(),
    headerValue: v.string(),
  })
);

const storedSecret = v.union(
  v.object({
    method: v.literal("bearer"),
    token: v.string(),
  }),
  v.object({
    method: v.literal("basic"),
    username: v.string(),
    password: v.string(),
  }),
  v.object({
    method: v.literal("header"),
    headerName: v.string(),
    headerValue: v.string(),
  })
);

const cryptoError = v.object({
  code: v.string(),
  message: v.string(),
});

const storedSecretResult = v.union(
  v.object({
    ok: v.literal(true),
    value: v.object({
      stored: storedSecret,
      fingerprint: v.string(),
    }),
  }),
  v.object({
    ok: v.literal(false),
    error: cryptoError,
  })
);

const secretCredentialResult = v.union(
  v.object({
    ok: v.literal(true),
    value: secretCredential,
  }),
  v.object({
    ok: v.literal(false),
    error: cryptoError,
  })
);

type SecretCredential = Infer<typeof secretCredential>;
type StoredSecret = Infer<typeof storedSecret>;
type CryptoError = Infer<typeof cryptoError>;

const toCryptoError = (code: string): CryptoError => ({
  code,
  message: "Secret cryptography failed.",
});

const getKey = (): Result<Buffer, CryptoError> => {
  const source = process.env[KEY_ENV];

  if (!source || source.length < 32) {
    return err(toCryptoError("secret_key_invalid"));
  }

  return ok(createHash("sha256").update(source).digest());
};

const encryptWithKey = (key: Buffer, value: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv(CIPHER, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
};

const decryptWithKey = (key: Buffer, value: string) => {
  const [version, iv, tag, encrypted] = value.split(".");

  if (
    version !== VERSION ||
    iv === undefined ||
    tag === undefined ||
    encrypted === undefined
  ) {
    throw new Error("Secret payload is invalid");
  }

  const decipher = createDecipheriv(CIPHER, key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
};

const encrypt = (key: Buffer, value: string) =>
  fromThrowable(encryptWithKey, () => toCryptoError("secret_encrypt_failed"))(
    key,
    value
  );

const decrypt = (key: Buffer, value: string) =>
  fromThrowable(decryptWithKey, () => toCryptoError("secret_decrypt_failed"))(
    key,
    value
  );

const getFingerprintValue = (credential: SecretCredential) => {
  if (credential.method === "bearer") {
    return credential.token;
  }

  if (credential.method === "basic") {
    return `${credential.username}:${credential.password}`;
  }

  return `${credential.headerName}:${credential.headerValue}`;
};

const fingerprint = (credential: SecretCredential) =>
  `sha256:${createHash("sha256").update(getFingerprintValue(credential)).digest("hex").slice(0, 16)}`;

const sealCredential = (
  key: Buffer,
  credential: SecretCredential
): Result<StoredSecret, CryptoError> => {
  if (credential.method === "bearer") {
    return encrypt(key, credential.token).map((token) => ({
      method: credential.method,
      token,
    }));
  }

  if (credential.method === "basic") {
    return encrypt(key, credential.username).andThen((username) =>
      encrypt(key, credential.password).map((password) => ({
        method: credential.method,
        username,
        password,
      }))
    );
  }

  return encrypt(key, credential.headerValue).map((headerValue) => ({
    method: credential.method,
    headerName: credential.headerName,
    headerValue,
  }));
};

const openCredential = (
  key: Buffer,
  stored: StoredSecret
): Result<SecretCredential, CryptoError> => {
  if (stored.method === "bearer") {
    return decrypt(key, stored.token).map((token) => ({
      method: stored.method,
      token,
    }));
  }

  if (stored.method === "basic") {
    return decrypt(key, stored.username).andThen((username) =>
      decrypt(key, stored.password).map((password) => ({
        method: stored.method,
        username,
        password,
      }))
    );
  }

  return decrypt(key, stored.headerValue).map((headerValue) => ({
    method: stored.method,
    headerName: stored.headerName,
    headerValue,
  }));
};

export const seal = internalAction({
  args: {
    credential: secretCredential,
  },
  returns: storedSecretResult,
  handler: (_ctx, args) => {
    const result = getKey().andThen((key) =>
      sealCredential(key, args.credential).map((stored) => ({
        stored,
        fingerprint: fingerprint(args.credential),
      }))
    );

    return result.match(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error })
    );
  },
});

export const open = internalAction({
  args: {
    stored: storedSecret,
  },
  returns: secretCredentialResult,
  handler: (_ctx, args) => {
    const result = getKey().andThen((key) => openCredential(key, args.stored));

    return result.match(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error })
    );
  },
});
