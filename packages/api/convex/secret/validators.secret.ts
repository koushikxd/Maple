import { type Infer, v } from "convex/values";

export const secretCredential = v.union(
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

export const storedSecret = secretCredential;

export type SecretCredential = Infer<typeof secretCredential>;
export type StoredSecret = Infer<typeof storedSecret>;
