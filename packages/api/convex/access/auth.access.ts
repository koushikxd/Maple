import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, QueryCtx } from "../_generated/server";

export type AccessCtx = {
  auth: QueryCtx["auth"];
  db: DatabaseReader;
};

export type AuthCtx = Pick<AccessCtx, "auth">;

export type UserAccess = {
  authId: string;
  user: Doc<"users">;
};

export type ProjectAccess = UserAccess & {
  project: Doc<"projects">;
};

export const requireIdentity = async (ctx: AuthCtx) => {
  const identity = await ctx.auth.getUserIdentity();

  if (!identity) {
    throw new Error("Not authenticated");
  }

  return identity;
};

export const getUserByAuthId = async (ctx: AccessCtx, authId: string) =>
  await ctx.db
    .query("users")
    .withIndex("by_authId", (q) => q.eq("authId", authId))
    .unique();

export const requireUser = async (ctx: AccessCtx): Promise<UserAccess> => {
  const identity = await requireIdentity(ctx);
  const authId = identity.subject;
  const user = await getUserByAuthId(ctx, authId);

  if (!user) {
    throw new Error("Unauthorized");
  }

  return { authId, user };
};

export const requireProjectForAuth = async (
  ctx: AccessCtx,
  projectId: Id<"projects">,
  authId: string
): Promise<ProjectAccess> => {
  const user = await getUserByAuthId(ctx, authId);

  if (!user) {
    throw new Error("Unauthorized");
  }

  const project = await ctx.db.get(projectId);

  if (!project || project.userId !== user._id) {
    throw new Error("Unauthorized");
  }

  return { authId, user, project };
};

export const requireProject = async (
  ctx: AccessCtx,
  projectId: Id<"projects">
): Promise<ProjectAccess> => {
  const access = await requireUser(ctx);
  const project = await ctx.db.get(projectId);

  if (!project || project.userId !== access.user._id) {
    throw new Error("Unauthorized");
  }

  return { ...access, project };
};
