"use client";

import type { Id } from "@workspace/api/model";
import { RotateCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { FindingsList } from "@/components/dashboard/findings";
import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Trace, type TraceStep } from "@/components/reports/trace";
import { Section } from "@/components/shared/section";
import {
  type FindingStatus,
  type ReportStatus,
  reportStatusTone,
  type Severity,
  type Verdict,
  verdictLabel,
  verdictTone,
} from "@/components/shared/tone";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useGenerateReport, useJobTrace, useReport } from "@/lib/api";
import { relativeTime } from "@/lib/format";

type ReportDoc = {
  _id: Id<"reports">;
  projectId: Id<"projects">;
  runId: Id<"runs">;
  baselineIds: Id<"runs">[];
  jobId?: Id<"jobs">;
  status: ReportStatus;
  verdict?: Verdict;
  title: string;
  summary?: { headline: string; body: string };
  evidence: Evidence[];
  recommendation?: { title: string; body: string };
  error?: { code: string; message: string; detail?: string };
  updatedAt: number;
};

type FindingRow = {
  _id: string;
  severity: Severity;
  status: FindingStatus;
  title: string;
  summary: string;
  updatedAt: number;
};

const Header = ({ report }: { report: ReportDoc }) => (
  <div className="space-y-2">
    <p className="font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
      Report · updated {relativeTime(report.updatedAt)}
    </p>
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="font-semibold text-2xl tracking-tight">{report.title}</h1>
      {report.verdict ? (
        <Badge variant={verdictTone[report.verdict]}>
          {verdictLabel[report.verdict]}
        </Badge>
      ) : (
        <Badge variant={reportStatusTone[report.status]}>
          {report.status === "generating" ? (
            <>
              <Spinner className="size-3" />
              generating
            </>
          ) : (
            report.status
          )}
        </Badge>
      )}
    </div>
    {report.summary?.headline ? (
      <p className="max-w-2xl text-muted-foreground leading-relaxed">
        {report.summary.headline}
      </p>
    ) : null}
  </div>
);

const Generating = ({ steps }: { steps: readonly TraceStep[] }) => (
  <Section title="Live analysis">
    <Trace steps={steps} />
  </Section>
);

const Failed = ({
  report,
  onRetry,
  retrying,
}: {
  report: ReportDoc;
  onRetry: () => void;
  retrying: boolean;
}) => (
  <Section title="Generation failed">
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="font-medium text-destructive text-sm">
          {report.error?.message ?? "The analysis pipeline did not complete."}
        </p>
        {report.error?.detail ? (
          <p className="font-mono text-muted-foreground text-xs">
            {report.error.detail}
          </p>
        ) : null}
      </div>
      <Button disabled={retrying} onClick={onRetry} size="sm" variant="outline">
        {retrying ? <Spinner /> : <RotateCwIcon aria-hidden />}
        Retry analysis
      </Button>
    </div>
  </Section>
);

const Ready = ({
  report,
  findings,
  steps,
}: {
  report: ReportDoc;
  findings: readonly FindingRow[];
  steps: readonly TraceStep[];
}) => (
  <div className="space-y-6">
    {report.summary?.body ? (
      <Section title="Summary">
        <p className="whitespace-pre-wrap text-foreground/90 text-sm leading-relaxed">
          {report.summary.body}
        </p>
      </Section>
    ) : null}

    {report.recommendation ? (
      <Section title="Recommendation">
        <div className="space-y-2">
          <p className="font-medium text-sm">{report.recommendation.title}</p>
          <p className="whitespace-pre-wrap text-muted-foreground text-sm leading-relaxed">
            {report.recommendation.body}
          </p>
        </div>
      </Section>
    ) : null}

    {report.evidence.length > 0 ? (
      <Section title="Evidence">
        <EvidenceList evidence={report.evidence} />
      </Section>
    ) : null}

    <Section title={`Findings · ${findings.length}`}>
      {findings.length > 0 ? (
        <FindingsList findings={findings} />
      ) : (
        <p className="py-2 text-muted-foreground text-sm">
          No findings were raised for this report.
        </p>
      )}
    </Section>

    {steps.length > 0 ? (
      <Accordion collapsible type="single">
        <AccordionItem
          className="overflow-hidden rounded-xl border-none bg-card ring-1 ring-foreground/10"
          value="trace"
        >
          <AccordionTrigger className="px-5 font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-widest hover:no-underline">
            Analysis trace · {steps.length} steps
          </AccordionTrigger>
          <AccordionContent className="px-5 pb-1">
            <Trace steps={steps} />
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    ) : null}
  </div>
);

const ReportDetailView = ({
  report,
  findings,
}: {
  report: ReportDoc;
  findings: readonly FindingRow[];
}) => {
  const router = useRouter();
  const generate = useGenerateReport();
  const trace = useJobTrace(report.jobId);
  const [retrying, setRetrying] = useState(false);
  const steps = (trace?.steps ?? []) as TraceStep[];

  const onRetry = () => {
    if (retrying) {
      return;
    }
    setRetrying(true);
    toast.loading("Retrying analysis…", { id: "retry-report" });
    generate({
      projectId: report.projectId,
      runId: report.runId,
      baselineIds: report.baselineIds,
    })
      .then((started) => {
        toast.success("Report ready", { id: "retry-report" });
        router.push(`/reports/${started.reportId}`);
      })
      .catch((cause) => {
        setRetrying(false);
        toast.error("Retry failed", {
          id: "retry-report",
          description:
            cause instanceof Error ? cause.message : "Could not generate.",
        });
      });
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <Header report={report} />
      {report.status === "generating" ? <Generating steps={steps} /> : null}
      {report.status === "failed" ? (
        <Failed onRetry={onRetry} report={report} retrying={retrying} />
      ) : null}
      {report.status === "ready" ? (
        <Ready findings={findings} report={report} steps={steps} />
      ) : null}
    </div>
  );
};

const DetailSkeleton = () => (
  <div className="mx-auto w-full max-w-3xl space-y-6">
    <Skeleton className="h-10 w-72" />
    <Skeleton className="h-40 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
  </div>
);

export const ReportDetail = ({ reportId }: { reportId: Id<"reports"> }) => {
  const detail = useReport(reportId);

  if (detail === undefined) {
    return <DetailSkeleton />;
  }

  return (
    <ReportDetailView
      findings={detail.findings as FindingRow[]}
      report={detail.report as ReportDoc}
    />
  );
};
