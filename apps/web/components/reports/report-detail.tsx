"use client";

import type { Id } from "@workspace/api/model";
import { ArrowLeftIcon, RotateCwIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FindingsList } from "@/components/dashboard/findings";
import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Trace, type TraceStep } from "@/components/reports/trace";
import { DeleteDialog } from "@/components/shared/delete";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useDeleteReport,
  useGenerateReport,
  useJobTrace,
  useReport,
} from "@/lib/api";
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

const Header = ({
  action,
  report,
}: {
  action: React.ReactNode;
  report: ReportDoc;
}) => (
  <div className="space-y-4">
    <Link
      className="inline-flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
      href="/reports"
    >
      <ArrowLeftIcon className="size-3.5" />
      Back to reports
    </Link>
    <div className="space-y-2">
      <p className="font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
        Report · updated {relativeTime(report.updatedAt)}
      </p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="font-semibold text-2xl tracking-tight">
            {report.title}
          </h1>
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
        {action}
      </div>
      {report.summary?.headline ? (
        <p className="max-w-2xl text-muted-foreground leading-relaxed">
          {report.summary.headline}
        </p>
      ) : null}
    </div>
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

type ReportTab = "overview" | "findings" | "trace";

const Ready = ({
  report,
  findings,
  steps,
}: {
  report: ReportDoc;
  findings: readonly FindingRow[];
  steps: readonly TraceStep[];
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");

  const tabs: { value: ReportTab; label: string; show: boolean }[] = [
    { value: "overview", label: "Overview", show: true },
    { value: "findings", label: "Findings", show: true },
    { value: "trace", label: "Analysis Trace", show: steps.length > 0 },
  ];

  const visibleTabs = tabs.filter((t) => t.show);

  return (
    <div className="space-y-6">
      <Tabs
        className="flex min-h-0 flex-1 flex-col"
        onValueChange={(next) => setActiveTab(next as ReportTab)}
        value={activeTab}
      >
        <TabsList>
          {visibleTabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent asChild forceMount key={activeTab} value={activeTab}>
            <motion.div
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              className="mt-4 flex h-full flex-col"
              exit={{
                opacity: 0,
                y: -4,
                filter: "blur(2px)",
                pointerEvents: "none",
              }}
              initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
              transition={{ duration: 0.2 }}
            >
              {activeTab === "overview" ? (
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
                        <p className="font-medium text-sm">
                          {report.recommendation.title}
                        </p>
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
                </div>
              ) : null}

              {activeTab === "findings" ? (
                <Section title={`Findings · ${findings.length}`}>
                  {findings.length > 0 ? (
                    <FindingsList findings={findings} />
                  ) : (
                    <p className="py-2 text-muted-foreground text-sm">
                      No findings were raised for this report.
                    </p>
                  )}
                </Section>
              ) : null}

              {activeTab === "trace" && steps.length > 0 ? (
                <Section title={`Analysis trace · ${steps.length} steps`}>
                  <Trace steps={steps} />
                </Section>
              ) : null}
            </motion.div>
          </TabsContent>
        </AnimatePresence>
      </Tabs>
    </div>
  );
};

const ReportDetailView = ({
  report,
  findings,
}: {
  report: ReportDoc;
  findings: readonly FindingRow[];
}) => {
  const router = useRouter();
  const deleteReport = useDeleteReport();
  const generate = useGenerateReport();
  const trace = useJobTrace(report.jobId);
  const [retrying, setRetrying] = useState(false);
  const steps = (trace?.steps ?? []) as TraceStep[];

  const onDelete = async () => {
    await deleteReport({ reportId: report._id });
    router.push("/reports");
  };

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
      <Header
        action={
          <DeleteDialog
            description="Deleting this report removes the report, findings, and trace. This cannot be undone."
            disabled={report.status === "generating"}
            label={`Delete ${report.title}`}
            onDelete={onDelete}
            success="Report deleted"
            title="Delete report?"
          />
        }
        report={report}
      />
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
