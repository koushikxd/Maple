"use client";

import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";

import { FindingsList } from "@/components/dashboard/findings";
import {
  ReportCard,
  type ReportCardModel,
} from "@/components/dashboard/report-card";
import { RunsTable } from "@/components/dashboard/runs";
import { StatCards } from "@/components/dashboard/stat-cards";
import { FindingsEmpty } from "@/components/empty/findings";
import { ReportsEmpty } from "@/components/empty/reports";
import { RunsEmpty } from "@/components/empty/runs";
import { Section } from "@/components/shared/section";
import type {
  FindingStatus,
  ReportStatus,
  RunStatus,
  Severity,
  Verdict,
} from "@/components/shared/tone";
import { UploadDialog } from "@/components/upload/dialog";

type Run = {
  _id: string;
  name: string;
  source: string;
  status: RunStatus;
  startedAt: number;
  endedAt: number;
  summary: { p95?: number };
};

type Finding = {
  _id: string;
  severity: Severity;
  status: FindingStatus;
  title: string;
  summary: string;
  updatedAt: number;
};

type Report = ReportCardModel & { status: ReportStatus; verdict?: Verdict };

type OverviewData = {
  project: { name: string };
  runs: readonly Run[];
  reports: readonly Report[];
  findings: readonly Finding[];
};

const ViewAll = ({ href }: { href: string }) => (
  <Link
    className="flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
    href={href}
  >
    View all
    <ArrowRightIcon aria-hidden className="size-3" />
  </Link>
);

export const Overview = ({ overview }: { overview: OverviewData }) => {
  const { project, runs, findings } = overview;
  // `reports.list` is unordered — sort desc by `updatedAt` for "recent" first.
  const reports = [...overview.reports].sort(
    (a, b) => b.updatedAt - a.updatedAt
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
            Dashboard
          </p>
          <h1 className="font-semibold text-2xl tracking-tight">
            {project.name}
          </h1>
        </div>
        <UploadDialog />
      </div>

      <StatCards
        openFindingsCount={findings.length}
        reports={reports}
        runs={runs}
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <Section
          actions={<ViewAll href="/runs" />}
          bodyClassName="p-0"
          className="lg:col-span-3"
          title="Recent runs"
        >
          {runs.length > 0 ? (
            <div className="px-2 pb-1">
              <RunsTable runs={runs.slice(0, 6)} />
            </div>
          ) : (
            <div className="p-3">
              <RunsEmpty />
            </div>
          )}
        </Section>

        <Section
          actions={findings.length > 0 ? <ViewAll href="/findings" /> : null}
          className="lg:col-span-2"
          title="Open findings"
        >
          {findings.length > 0 ? (
            <FindingsList findings={findings.slice(0, 5)} />
          ) : (
            <FindingsEmpty />
          )}
        </Section>
      </div>

      <Section
        actions={reports.length > 0 ? <ViewAll href="/reports" /> : null}
        title="Recent reports"
      >
        {reports.length > 0 ? (
          <div className="space-y-2">
            {reports.slice(0, 4).map((report) => (
              <ReportCard key={report._id} report={report} />
            ))}
          </div>
        ) : (
          <ReportsEmpty />
        )}
      </Section>
    </div>
  );
};
