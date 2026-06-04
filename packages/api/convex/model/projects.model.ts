import type { Doc } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";
import type { AuthUser } from "@/access/auth.access";

type CreateProjectArgs = {
  name: string;
  slug: string;
};

export const listProjects = async (ctx: QueryCtx, userId: string) =>
  await ctx.db
    .query("projects")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(20);

export const createProject = async (
  ctx: MutationCtx,
  user: AuthUser,
  args: CreateProjectArgs
) => {
  const existing = await ctx.db
    .query("projects")
    .withIndex("by_userId_slug", (q) =>
      q.eq("userId", user._id).eq("slug", args.slug)
    )
    .unique();

  if (existing) {
    throw new Error("Project slug already exists");
  }

  return await ctx.db.insert("projects", {
    userId: user._id,
    name: args.name,
    slug: args.slug,
    updatedAt: Date.now(),
  });
};

export const archiveProject = async (
  ctx: MutationCtx,
  project: Doc<"projects">
) => {
  await ctx.db.patch(project._id, {
    archivedAt: Date.now(),
    updatedAt: Date.now(),
  });
};
