import type { Id } from "@workspace/api/model";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import {
  type ReportStatus,
  reportStatusTone,
  type Verdict,
  verdictLabel,
  verdictTone,
} from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { relativeTime } from "@/lib/format";

export type ReportCardModel = {
  _id: Id<"reports">;
  status: ReportStatus;
  verdict?: Verdict;
  title: string;
  summary?: { headline: string };
  updatedAt: number;
};

type ReportCardProps = {
  report: ReportCardModel;
  action?: React.ReactNode;
};

export const ReportCard = ({ action, report }: ReportCardProps) => {
  const generating = report.status === "generating";

  return (
    <div className="group flex items-center gap-2 rounded-xl border border-foreground/10 px-4 py-3 transition-colors hover:border-foreground/25 hover:bg-muted/50">
      <Link
        className="flex min-w-0 flex-1 items-center gap-4"
        href={`/reports/${report._id}`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            {report.verdict ? (
              <Badge variant={verdictTone[report.verdict]}>
                {verdictLabel[report.verdict]}
              </Badge>
            ) : (
              <Badge variant={reportStatusTone[report.status]}>
                {generating ? (
                  <>
                    <Spinner className="size-3" />
                    generating
                  </>
                ) : (
                  report.status
                )}
              </Badge>
            )}
            <p className="truncate font-medium text-sm">{report.title}</p>
          </div>
          {report.summary?.headline ? (
            <p className="truncate text-muted-foreground text-xs">
              {report.summary.headline}
            </p>
          ) : null}
        </div>
        <span className="shrink-0 text-[11px] text-muted-foreground/60">
          {relativeTime(report.updatedAt)}
        </span>
        <ChevronRightIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/30 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground"
        />
      </Link>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
};
