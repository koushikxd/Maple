import { v } from "convex/values";

export const nullableBoolean = v.optional(v.union(v.null(), v.boolean()));
export const nullableNumber = v.optional(v.union(v.null(), v.number()));
export const nullableString = v.optional(v.union(v.null(), v.string()));
