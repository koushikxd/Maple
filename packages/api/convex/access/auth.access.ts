import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";
import { authComponent } from "@/auth/auth";

export type AccessCtx = MutationCtx | QueryCtx;

export type MutationAccessCtx = MutationCtx;

export type AuthUser = Awaited<ReturnType<typeof authComponent.getAuthUser>>;

export type UserAccess = {
  authId: string;
  user: AuthUser;
};

export type ProjectAccess = UserAccess & {
  project: Doc<"projects">;
};

export const getUserByAuthId = async (ctx: AccessCtx, authId: string) =>
  await authComponent.getAnyUserById(ctx, authId);

export const requireUser = async (ctx: AccessCtx): Promise<UserAccess> => {
  const user = await authComponent.safeGetAuthUser(ctx);

  if (!user) {
    throw new Error("Not authenticated");
  }

  return { authId: user._id, user };
};

export const requireProjectForAuth = async (
  ctx: MutationAccessCtx,
  projectId: Id<"projects">,
  authId: string
): Promise<ProjectAccess> => {
  const user = await authComponent.getAnyUserById(ctx, authId);

  if (!user) {
    throw new Error("Unauthorized");
  }

  const project = await ctx.db.get(projectId);

  if (!project || project.userId !== authId) {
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

  if (!project || project.userId !== access.authId) {
    throw new Error("Unauthorized");
  }

  return { ...access, project };
};
