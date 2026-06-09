"use client";

import { FileTextIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import {
  ReportCard,
  type ReportCardModel,
} from "@/components/dashboard/report-card";
import { ReportsEmpty } from "@/components/empty/reports";
import { DeleteDialog } from "@/components/shared/delete";
import { ListSkeleton } from "@/components/shared/list-skeleton";
import { Section } from "@/components/shared/section";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useActiveProjectId, useDeleteReport, useReports } from "@/lib/api";

type ReportFilterStatus = "all" | "failed" | "passed";

const STATUSES: { value: ReportFilterStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "failed", label: "Regressions" },
  { value: "passed", label: "Passed" },
];

const SECTION_TITLES: Record<ReportFilterStatus, string> = {
  all: "All Reports",
  failed: "Regressions",
  passed: "Passed Reports",
};

const Body = ({
  reports,
  status,
}: {
  reports: readonly ReportCardModel[] | undefined;
  status: ReportFilterStatus;
}) => {
  const deleteReport = useDeleteReport();

  if (reports === undefined) {
    return <ListSkeleton rows={6} />;
  }
  if (reports.length === 0) {
    if (status === "all") {
      return <ReportsEmpty />;
    }
    if (status === "failed") {
      return (
        <Empty role="status">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileTextIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No regressions detected</EmptyTitle>
            <EmptyDescription>All analyzed reports are clean.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }
    return (
      <Empty role="status">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileTextIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No clean runs</EmptyTitle>
          <EmptyDescription>
            Reports where no regressions were detected will appear here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <div className="space-y-2">
      {reports.map((report) => (
        <ReportCard
          action={
            <DeleteDialog
              description="Deleting this report removes the report, findings, and trace. This cannot be undone."
              disabled={report.status === "generating"}
              label={`Delete ${report.title}`}
              onDelete={async () => {
                await deleteReport({ reportId: report._id });
              }}
              success="Report deleted"
              title="Delete report?"
            />
          }
          key={report._id}
          report={report}
        />
      ))}
    </div>
  );
};

const Page = () => {
  const projectId = useActiveProjectId();
  const reports = useReports(projectId);
  const [status, setStatus] = useState<ReportFilterStatus>("all");

  // `reports.list` is unordered (`by_projectId .take(20)`) — sort desc by
  // `updatedAt` so the latest report leads.
  const sorted = reports
    ? [...(reports as ReportCardModel[])].sort(
        (a, b) => b.updatedAt - a.updatedAt
      )
    : undefined;

  const filtered = sorted
    ? sorted.filter((r) => {
        if (status === "all") return true;
        if (status === "failed") return r.verdict === "failed";
        if (status === "passed") return r.verdict === "passed";
        return true;
      })
    : undefined;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="font-semibold text-2xl tracking-tight">Reports</h1>
      </div>

      <Tabs
        className="flex min-h-0 flex-1 flex-col"
        onValueChange={(next) => setStatus(next as ReportFilterStatus)}
        value={status}
      >
        <TabsList className="rounded-2xl border-0 bg-white py-5 dark:bg-[#181818]">
          {STATUSES.map((s) => (
            <TabsTrigger className="py-4" key={s.value} value={s.value}>
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent asChild forceMount key={status} value={status}>
            <motion.div
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              className="mt-4"
              exit={{
                opacity: 0,
                y: -4,
                filter: "blur(2px)",
                pointerEvents: "none",
              }}
              initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
              transition={{ duration: 0.2 }}
            >
              <Section
                bodyClassName="flex min-h-0 flex-1 flex-col"
                className="flex min-h-[26rem] flex-col"
                title={SECTION_TITLES[status]}
              >
                <Body reports={filtered} status={status} />
              </Section>
            </motion.div>
          </TabsContent>
        </AnimatePresence>
      </Tabs>
    </div>
  );
};

export default Page;
