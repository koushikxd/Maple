import { v } from "convex/values";
import { internalMutation, internalQuery } from "@/_generated/server";
import { getUserByAuthId } from "@/access/auth.access";

const alertResult = v.object({
  status: v.union(v.literal("sent"), v.literal("skipped"), v.literal("failed")),
  reason: v.optional(v.string()),
});
const MAX_REPORT_STEPS = 16;

const STEP_TITLES = {
  failed: "Owner email alert failed",
  sent: "Sent owner email alert",
  skipped: "Skipped owner email alert",
} as const satisfies Record<"failed" | "sent" | "skipped", string>;

type AlertData = {
  project: {
    name: string;
    userId: string;
  };
  report: {
    _id: string;
    title: string;
    verdict?: string;
    recommendation?: {
      title: string;
      body: string;
    };
  };
  run: {
    name: string;
  };
  findings: {
    title: string;
    severity: string;
    summary: string;
  }[];
};

export const loadReport = internalQuery({
  args: {
    projectId: v.id("projects"),
    reportId: v.id("reports"),
  },
  returns: v.union(
    v.null(),
    v.object({
      project: v.object({
        name: v.string(),
        userId: v.string(),
      }),
      report: v.object({
        _id: v.string(),
        title: v.string(),
        verdict: v.optional(v.string()),
        recommendation: v.optional(
          v.object({
            title: v.string(),
            body: v.string(),
          })
        ),
      }),
      run: v.object({
        name: v.string(),
      }),
      findings: v.array(
        v.object({
          title: v.string(),
          severity: v.string(),
          summary: v.string(),
        })
      ),
    })
  ),
  handler: async (ctx, args): Promise<AlertData | null> => {
    const report = await ctx.db.get(args.reportId);

    if (!report || report.projectId !== args.projectId) {
      return null;
    }

    if (report.status !== "ready") {
      return null;
    }

    const project = await ctx.db.get(report.projectId);
    const run = await ctx.db.get(report.runId);

    if (!(project && run)) {
      return null;
    }

    const findings = await ctx.db
      .query("findings")
      .withIndex("by_reportId", (q) => q.eq("reportId", report._id))
      .take(50);

    return {
      project: {
        name: project.name,
        userId: project.userId,
      },
      report: {
        _id: report._id,
        title: report.title,
        ...(report.verdict === undefined ? {} : { verdict: report.verdict }),
        ...(report.recommendation === undefined
          ? {}
          : { recommendation: report.recommendation }),
      },
      run: {
        name: run.name,
      },
      findings: findings
        .filter((finding) => finding.status === "open")
        .map((finding) => ({
          title: finding.title,
          severity: finding.severity,
          summary: finding.summary,
        })),
    };
  },
});

export const getOwner = internalQuery({
  args: {
    authId: v.string(),
  },
  returns: v.union(
    v.null(),
    v.object({
      email: v.string(),
    })
  ),
  handler: async (ctx, args) => {
    const user = await getUserByAuthId(ctx, args.authId);

    if (!user) {
      return null;
    }

    return { email: user.email };
  },
});

export const recordStep = internalMutation({
  args: {
    projectId: v.id("projects"),
    jobId: v.id("jobs"),
    reportId: v.id("reports"),
    result: alertResult,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const latest = await ctx.db
      .query("steps")
      .withIndex("by_jobId_order", (q) => q.eq("jobId", args.jobId))
      .order("desc")
      .take(1);
    const order = latest[0] === undefined ? 0 : latest[0].order + 1;

    if (order >= MAX_REPORT_STEPS) {
      return null;
    }

    await ctx.db.insert("steps", {
      projectId: args.projectId,
      jobId: args.jobId,
      agent: "lead",
      kind: "note",
      status: args.result.status === "failed" ? "failed" : "succeeded",
      title: STEP_TITLES[args.result.status],
      ...(args.result.reason === undefined
        ? {}
        : { summary: args.result.reason }),
      evidence: [
        {
          kind: "report",
          id: args.reportId,
          label: "Alert report",
        },
      ],
      order,
    });

    return null;
  },
});
