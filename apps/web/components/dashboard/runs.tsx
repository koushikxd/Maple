import type { Id } from "@workspace/api/model";
import Link from "next/link";

import { SourceIcon } from "@/components/icons/sources";
import { type RunStatus, runStatusTone } from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatCount,
  formatDuration,
  formatLatency,
  formatPct,
  relativeTime,
} from "@/lib/format";

type RunRow = {
  _id: Id<"runs">;
  endedAt: number;
  name: string;
  source: string;
  startedAt: number;
  status: RunStatus;
  summary: { requestCount: number; errorRate: number; p95?: number };
};

type RunsTableProps = {
  action?: (run: RunRow) => React.ReactNode;
  runs: readonly RunRow[];
};

const SegmentedBar = ({
  status,
  errorRate,
}: {
  status: RunStatus;
  errorRate: number;
}) => {
  let color = "var(--success)"; // Green for perfect ready runs
  let pct = Math.max(0, Math.min(100, Math.round((1 - errorRate) * 100)));

  if (status === "processing") {
    color = "var(--chart-1)"; // Telemetry blue for running/processing runs
    pct = 50;
  } else if (errorRate >= 0.1) {
    color = "var(--destructive)"; // Red for runs with high error rates (>= 10%)
  } else if (errorRate > 0) {
    color = "var(--warning)"; // Orange for runs with minor errors (> 0%)
  }

  const totalSegments = 15;
  const activeSegments = Math.round((pct * totalSegments) / 100);

  return (
    <div className="flex select-none items-center gap-2.5">
      <div
        className="flex items-center gap-[2px] py-1"
        title={status === "processing" ? "Running" : `${pct}% Success`}
      >
        {Array.from({ length: totalSegments }).map((_, i) => {
          const isActive = i < activeSegments;
          return (
            <div
              className="h-3 w-[3px] rounded-[1px] transition-all duration-300"
              // biome-ignore lint/suspicious/noArrayIndexKey: static segments
              key={i}
              style={{
                backgroundColor: color,
                opacity: isActive ? 1 : 0.15,
              }}
            />
          );
        })}
      </div>
      <span className="w-8 text-right font-pixel text-muted-foreground text-xs">
        {status === "processing" ? "—" : `${pct}%`}
      </span>
    </div>
  );
};

export const RunsTable = ({ action, runs }: RunsTableProps) => (
  <Table className="table-fixed">
    <TableHeader>
      <TableRow>
        <TableHead className="w-[16%] truncate">Name</TableHead>
        <TableHead className="w-[8%] text-center">Status</TableHead>
        <TableHead className="hidden w-[16%] sm:table-cell">Health</TableHead>
        <TableHead className="w-[10%]">Source</TableHead>
        <TableHead className="hidden w-[10%] text-center md:table-cell">
          Requests
        </TableHead>
        <TableHead className="hidden w-[8%] text-center md:table-cell">
          Error
        </TableHead>
        <TableHead className="hidden w-[8%] text-center lg:table-cell">
          p95
        </TableHead>
        <TableHead className="w-[10%] text-center">Duration</TableHead>
        <TableHead className="w-[12%] text-center">Started</TableHead>
        {action ? <TableHead className="w-[6%]" /> : null}
      </TableRow>
    </TableHeader>
    <TableBody>
      {runs.map((run) => (
        <TableRow className="group" key={run._id}>
          <TableCell className="max-w-[0] truncate font-medium">
            <Link
              className="-mx-1 block truncate rounded px-1 transition-colors hover:underline group-hover:text-foreground"
              href={`/runs/${run._id}`}
            >
              {run.name}
            </Link>
          </TableCell>
          <TableCell className="text-center">
            <Badge className="capitalize" variant={runStatusTone[run.status]}>
              {run.status}
            </Badge>
          </TableCell>
          <TableCell className="hidden sm:table-cell">
            <SegmentedBar
              errorRate={run.summary.errorRate}
              status={run.status}
            />
          </TableCell>
          <TableCell className="text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="flex w-4 shrink-0 justify-center">
                <SourceIcon className="size-3.5" source={run.source} />
              </span>
              {run.source}
            </span>
          </TableCell>
          <TableCell className="hidden text-center text-muted-foreground tabular-nums md:table-cell">
            {formatCount(run.summary.requestCount)}
          </TableCell>
          <TableCell className="hidden text-center text-muted-foreground tabular-nums md:table-cell">
            {formatPct(run.summary.errorRate)}
          </TableCell>
          <TableCell className="hidden text-center text-muted-foreground tabular-nums lg:table-cell">
            {formatLatency(run.summary.p95)}
          </TableCell>
          <TableCell className="text-center text-muted-foreground tabular-nums">
            {formatDuration(run.startedAt, run.endedAt)}
          </TableCell>
          <TableCell className="text-center text-muted-foreground">
            {relativeTime(run.startedAt)}
          </TableCell>
          {action ? (
            <TableCell className="text-right">{action(run)}</TableCell>
          ) : null}
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
