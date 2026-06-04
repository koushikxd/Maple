import { formatDistanceToNow } from "date-fns";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type RunRow = {
  _id: string;
  endedAt: number;
  name: string;
  source: string;
  startedAt: number;
  status: "processing" | "ready" | "failed";
};

type RunsTableProps = {
  runs: readonly RunRow[];
};

const STATUS_TONE: Record<
  RunRow["status"],
  "secondary" | "default" | "destructive"
> = {
  processing: "secondary",
  ready: "default",
  failed: "destructive",
};

const formatDuration = (startedAt: number, endedAt: number) => {
  const seconds = Math.max(0, Math.round((endedAt - startedAt) / 1000));
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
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
        <TableRow key={run._id}>
          <TableCell className="font-medium">{run.name}</TableCell>
          <TableCell>
            <Badge variant={STATUS_TONE[run.status]}>{run.status}</Badge>
          </TableCell>
          <TableCell className="text-muted-foreground">{run.source}</TableCell>
          <TableCell className="text-muted-foreground">
            {formatDuration(run.startedAt, run.endedAt)}
          </TableCell>
          <TableCell className="text-right text-muted-foreground">
            {formatDistanceToNow(run.startedAt, { addSuffix: true })}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
