import Link from "next/link";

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
import { formatDuration, relativeTime } from "@/lib/format";

type RunRow = {
  _id: string;
  endedAt: number;
  name: string;
  source: string;
  startedAt: number;
  status: RunStatus;
};

type RunsTableProps = {
  runs: readonly RunRow[];
};

export const RunsTable = ({ runs }: RunsTableProps) => (
  <Table>
    <TableHeader>
      <TableRow>
        <TableHead>Name</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Source</TableHead>
        <TableHead>Duration</TableHead>
        <TableHead className="text-right">Started</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {runs.map((run) => (
        <TableRow className="group" key={run._id}>
          <TableCell className="font-medium">
            <Link
              className="-mx-1 block rounded px-1 transition-colors hover:underline group-hover:text-foreground"
              href={`/runs/${run._id}`}
            >
              {run.name}
            </Link>
          </TableCell>
          <TableCell>
            <Badge className="capitalize" variant={runStatusTone[run.status]}>
              {run.status}
            </Badge>
          </TableCell>
          <TableCell className="text-muted-foreground">{run.source}</TableCell>
          <TableCell className="text-muted-foreground tabular-nums">
            {formatDuration(run.startedAt, run.endedAt)}
          </TableCell>
          <TableCell className="text-right text-muted-foreground">
            {relativeTime(run.startedAt)}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
