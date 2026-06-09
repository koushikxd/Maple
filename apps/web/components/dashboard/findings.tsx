"use client";

import Link from "next/link";

import {
  type FindingStatus,
  findingStatusTone,
  type Severity,
  severityTone,
} from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type FindingRow = {
  _id: string;
  severity: Severity;
  status: FindingStatus;
  summary: string;
  title: string;
  updatedAt: number;
};

type FindingsListProps = {
  findings: readonly FindingRow[];
  /** When set, rows become selectable buttons (inbox); otherwise link to `/findings`. */
  onSelect?: (findingId: string) => void;
  selectedId?: string | null;
};

const Row = ({
  finding,
  selected,
}: {
  finding: FindingRow;
  selected: boolean;
}) => (
  <div
    className={cn(
      "space-y-1.5 rounded-2xl border bg-background px-3.5 py-3 transition-colors",
      selected
        ? "border-foreground/25 bg-muted"
        : "border-transparent hover:border-foreground/20 hover:bg-muted/50"
    )}
  >
    <div className="flex items-center gap-2">
      <Badge variant={severityTone[finding.severity]}>{finding.severity}</Badge>
      <Badge variant={findingStatusTone[finding.status]}>
        {finding.status}
      </Badge>
      <span className="ml-auto text-[11px] text-muted-foreground/60">
        {relativeTime(finding.updatedAt)}
      </span>
    </div>
    <p className="truncate font-medium text-sm leading-snug">{finding.title}</p>
    <p className="line-clamp-2 text-muted-foreground text-xs leading-relaxed">
      {finding.summary}
    </p>
  </div>
);

export const FindingsList = ({
  findings,
  onSelect,
  selectedId,
}: FindingsListProps) => (
  <div className="space-y-2">
    {findings.map((finding) =>
      onSelect ? (
        <button
          className="block w-full text-left"
          key={finding._id}
          onClick={() => onSelect(finding._id)}
          type="button"
        >
          <Row finding={finding} selected={selectedId === finding._id} />
        </button>
      ) : (
        <Link className="block" href="/findings" key={finding._id}>
          <Row finding={finding} selected={false} />
        </Link>
      )
    )}
  </div>
);
