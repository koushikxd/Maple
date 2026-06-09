"use client";

import {
  ReportCard,
  type ReportCardModel,
} from "@/components/dashboard/report-card";
import { ReportsEmpty } from "@/components/empty/reports";
import { ListSkeleton } from "@/components/shared/list-skeleton";
import { Section } from "@/components/shared/section";
import { useActiveProjectId, useReports } from "@/lib/api";

const Body = ({
  reports,
}: {
  reports: readonly ReportCardModel[] | undefined;
}) => {
  if (reports === undefined) {
    return <ListSkeleton rows={6} />;
  }
  if (reports.length === 0) {
    return <ReportsEmpty />;
  }
  return (
    <div className="space-y-2">
      {reports.map((report) => (
        <ReportCard key={report._id} report={report} />
      ))}
    </div>
  );
};

const Page = () => {
  const projectId = useActiveProjectId();
  const reports = useReports(projectId);

  // `reports.list` is unordered (`by_projectId .take(20)`) — sort desc by
  // `updatedAt` so the latest report leads.
  const sorted = reports
    ? [...(reports as ReportCardModel[])].sort(
        (a, b) => b.updatedAt - a.updatedAt
      )
    : undefined;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="font-semibold text-2xl tracking-tight">Reports</h1>
      </div>
      <Section
        bodyClassName="flex min-h-0 flex-1 flex-col"
        className="flex min-h-[26rem] flex-col"
        title="All Reports"
      >
        <Body reports={sorted} />
      </Section>
    </div>
  );
};

export default Page;
