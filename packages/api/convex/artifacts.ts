import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import { artifactView } from "./access/view.access";
import { getArtifact, listArtifacts } from "./model/artifacts.model";

const detailView = v.object({
  artifact: artifactView,
  url: v.union(v.string(), v.null()),
});

export const list = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.array(artifactView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listArtifacts(ctx, args.projectId);
  },
});

export const get = query({
  args: {
    artifactId: v.id("artifacts"),
  },
  returns: detailView,
  handler: async (ctx, args) => {
    const artifact = await getArtifact(ctx, args.artifactId);

    if (!artifact) {
      throw new Error("Artifact not found");
    }

    await requireProject(ctx, artifact.projectId);

    return {
      artifact,
      url: await ctx.storage.getUrl(artifact.storageId),
    };
  },
});
