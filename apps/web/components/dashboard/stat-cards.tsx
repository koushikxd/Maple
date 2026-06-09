import {
  type Verdict,
  verdictLabel,
  verdictTone,
} from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import { formatCount, formatLatency } from "@/lib/format";
import { cn } from "@/lib/utils";

type Report = { verdict?: Verdict; status: string };
type Run = { summary: { p95?: number } };

type StatCardsProps = {
  reports: readonly Report[];
  openFindingsCount: number;
  runs: readonly Run[];
};

const Stat = ({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) => (
  <div className="space-y-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
    <p className="font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
      {label}
    </p>
    <div className={cn("font-semibold text-2xl tabular-nums", className)}>
      {value}
    </div>
  </div>
);

export const StatCards = ({
  reports,
  openFindingsCount,
  runs,
}: StatCardsProps) => {
  const latestReport = reports[0];
  const latestVerdict = latestReport?.verdict;
  const latestP95 = runs[0]?.summary.p95;

  const verdictValue = (() => {
    if (latestVerdict) {
      return (
        <Badge className="text-sm" variant={verdictTone[latestVerdict]}>
          {verdictLabel[latestVerdict]}
        </Badge>
      );
    }
    if (latestReport?.status === "generating") {
      return (
        <span className="text-base text-muted-foreground">Generating…</span>
      );
    }
    return <span className="text-base text-muted-foreground">—</span>;
  })();

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Latest verdict" value={verdictValue} />
      <Stat label="Open findings" value={formatCount(openFindingsCount)} />
      <Stat label="Total runs" value={formatCount(runs.length)} />
      <Stat label="Latest p95" value={formatLatency(latestP95)} />
    </div>
  );
};
