"use node";

import { makeFunctionReference } from "convex/server";
import { type Infer, v } from "convex/values";
import { Resend } from "resend";
import type { Id } from "@/_generated/dataModel";
import { internalAction } from "@/_generated/server";

const KEY_ENV = "RESEND_API_KEY";
const FROM_ENV = "MAPLE_EMAIL_FROM";
const URL_ENV = "MAPLE_EMAIL_BASE_URL";
const RESEND_URL_ENV = "MAPLE_RESEND_BASE_URL";
const TRAILING_SLASH = /\/$/;
const ALERT_SEVERITIES = new Set(["critical", "high"]);
const MAX_FINDINGS = 5;

const alertResult = v.object({
  status: v.union(v.literal("sent"), v.literal("skipped"), v.literal("failed")),
  reason: v.optional(v.string()),
});

const alertData = v.object({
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
});

const owner = v.object({
  email: v.string(),
});

type AlertData = Infer<typeof alertData>;
type AlertResult = Infer<typeof alertResult>;
type Finding = AlertData["findings"][number];

type ReportArgs = {
  projectId: Id<"projects">;
  reportId: Id<"reports">;
};

type RecordArgs = ReportArgs & {
  jobId: Id<"jobs">;
  result: AlertResult;
};

type OwnerArgs = {
  authId: string;
};

const loadReportQuery = makeFunctionReference<
  "query",
  ReportArgs,
  AlertData | null
>("alerts:loadReport");

const getOwnerQuery = makeFunctionReference<
  "query",
  OwnerArgs,
  Infer<typeof owner> | null
>("alerts:getOwner");

const recordStepMutation = makeFunctionReference<"mutation", RecordArgs, null>(
  "alerts:recordStep"
);

const isAlertFinding = (finding: Finding) =>
  ALERT_SEVERITIES.has(finding.severity);

const shouldSendAlert = (data: AlertData) =>
  data.report.verdict === "failed" || data.findings.some(isAlertFinding);

const getReportUrl = (reportId: string) => {
  const base = process.env[URL_ENV];

  if (!base) {
    return;
  }

  return `${base.replace(TRAILING_SLASH, "")}/reports/${reportId}`;
};

const textLine = (value: string) => value.replace(/\s+/g, " ").trim();

const buildText = (data: AlertData, url: string | undefined) => {
  const findings = data.findings.filter(isAlertFinding).slice(0, MAX_FINDINGS);
  const lines = [
    `Maple detected a performance issue in ${data.project.name}.`,
    "",
    `Report: ${data.report.title}`,
    `Candidate run: ${data.run.name}`,
    `Verdict: ${data.report.verdict ?? "unknown"}`,
  ];

  if (findings.length > 0) {
    lines.push("", "Findings:");

    for (const finding of findings) {
      lines.push(
        `- [${finding.severity}] ${textLine(finding.title)}: ${textLine(
          finding.summary
        )}`
      );
    }
  }

  if (data.report.recommendation) {
    lines.push(
      "",
      `Recommendation: ${textLine(data.report.recommendation.title)}`,
      textLine(data.report.recommendation.body)
    );
  }

  if (url) {
    lines.push("", `Open report: ${url}`);
  }

  return lines.join("\n");
};

export const report = internalAction({
  args: {
    projectId: v.id("projects"),
    reportId: v.id("reports"),
    jobId: v.id("jobs"),
  },
  returns: alertResult,
  handler: async (ctx, args): Promise<AlertResult> => {
    const data = await ctx.runQuery(loadReportQuery, {
      projectId: args.projectId,
      reportId: args.reportId,
    });
    let result: AlertResult;

    if (!data) {
      result = { status: "skipped", reason: "report_not_ready" };
    } else if (shouldSendAlert(data)) {
      const key = process.env[KEY_ENV];
      const from = process.env[FROM_ENV];

      if (key && from) {
        const user = await ctx.runQuery(getOwnerQuery, {
          authId: data.project.userId,
        });

        if (user?.email) {
          const baseUrl = process.env[RESEND_URL_ENV];
          const resend = new Resend(
            key,
            baseUrl === undefined ? undefined : { baseUrl }
          );
          const sent = await resend.emails.send({
            from,
            to: user.email,
            subject: `[Maple] ${data.project.name}: ${data.report.title}`,
            text: buildText(data, getReportUrl(data.report._id)),
          });

          result = sent.error
            ? { status: "failed", reason: sent.error.message }
            : { status: "sent" };
        } else {
          result = { status: "skipped", reason: "owner_email_missing" };
        }
      } else {
        result = { status: "skipped", reason: "email_not_configured" };
      }
    } else {
      result = { status: "skipped", reason: "no_alert_trigger" };
    }

    await ctx.runMutation(recordStepMutation, {
      ...args,
      result,
    });

    return result;
  },
});
