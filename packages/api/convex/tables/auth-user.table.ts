import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  nullableBoolean,
  nullableString,
} from "@/tables/auth-validators.table";

export const user = defineTable({
  name: v.string(),
  email: v.string(),
  emailVerified: v.boolean(),
  image: nullableString,
  createdAt: v.number(),
  updatedAt: v.number(),
  twoFactorEnabled: nullableBoolean,
  isAnonymous: nullableBoolean,
  username: nullableString,
  displayUsername: nullableString,
  phoneNumber: nullableString,
  phoneNumberVerified: nullableBoolean,
  userId: nullableString,
})
  .index("email_name", ["email", "name"])
  .index("name", ["name"])
  .index("userId", ["userId"])
  .index("username", ["username"])
  .index("phoneNumber", ["phoneNumber"]);
