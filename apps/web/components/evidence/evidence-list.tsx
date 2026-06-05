import {
  ActivityIcon,
  BoxIcon,
  FileTextIcon,
  GaugeIcon,
  type LucideIcon,
  PlugIcon,
  ScrollTextIcon,
  WorkflowIcon,
} from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Evidence citation as returned by the backend (the `evidence` validator union).
 * Each entry points at an entity by `kind`/`id` with a display `label`.
 */
export type Evidence = {
  kind:
    | "connection"
    | "metric"
    | "artifact"
    | "extract"
    | "step"
    | "run"
    | "report";
  id: string;
  label: string;
};

const KIND_META: Record<Evidence["kind"], { icon: LucideIcon; tag: string }> = {
  connection: { icon: PlugIcon, tag: "connection" },
  metric: { icon: GaugeIcon, tag: "metric" },
  artifact: { icon: BoxIcon, tag: "artifact" },
  extract: { icon: ScrollTextIcon, tag: "extract" },
  step: { icon: WorkflowIcon, tag: "step" },
  run: { icon: ActivityIcon, tag: "run" },
  report: { icon: FileTextIcon, tag: "report" },
};

/** Resolve a citation to an in-app route, or `null` if it has no detail page. */
const hrefFor = (item: Evidence): string | null => {
  switch (item.kind) {
    case "run":
      return `/runs/${item.id}`;
    case "report":
      return `/reports/${item.id}`;
    default:
      return null;
  }
};

const CHIP_CLASS =
  "group inline-flex max-w-full items-center gap-1.5 rounded-lg border border-foreground/10 bg-background px-2 py-1 text-xs transition-colors";

const Chip = ({ item }: { item: Evidence }) => {
  const { icon: Icon, tag } = KIND_META[item.kind];
  const href = hrefFor(item);

  const body = (
    <>
      <Icon aria-hidden className="size-3 shrink-0 text-muted-foreground/50" />
      <span className="truncate text-foreground/80">{item.label}</span>
      <span className="shrink-0 font-mono text-[9px] text-muted-foreground/40 uppercase tracking-wider">
        {tag}
      </span>
    </>
  );

  if (href) {
    return (
      <Link
        className={cn(CHIP_CLASS, "hover:border-foreground/25 hover:bg-muted")}
        href={href}
      >
        {body}
      </Link>
    );
  }

  return <span className={CHIP_CLASS}>{body}</span>;
};

type EvidenceListProps = {
  evidence: readonly Evidence[];
  className?: string;
};

/** Compact, linkable citation chips shared by reports, findings, the assistant. */
export const EvidenceList = ({ evidence, className }: EvidenceListProps) => {
  if (evidence.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {evidence.map((item) => (
        <Chip item={item} key={`${item.kind}:${item.id}`} />
      ))}
    </div>
  );
};
