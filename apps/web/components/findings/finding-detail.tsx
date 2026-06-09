"use client";

import type { Id } from "@workspace/api/model";
import {
  CheckCircle2Icon,
  EyeIcon,
  RotateCcwIcon,
  SparklesIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  type Evidence,
  EvidenceList,
} from "@/components/evidence/evidence-list";
import { Section } from "@/components/shared/section";
import {
  type FindingStatus,
  findingStatusTone,
  type Severity,
  severityTone,
} from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFinding, useUpdateFindingStatus } from "@/lib/api";
import { relativeTime } from "@/lib/format";

type FindingDoc = {
  _id: Id<"findings">;
  projectId: Id<"projects">;
  severity: Severity;
  status: FindingStatus;
  title: string;
  summary: string;
  evidence: Evidence[];
  recommendation?: { title: string; body: string };
  analysis?: {
    meaning: string;
    next: string;
    caveat?: string;
    citations: Evidence[];
    generatedAt: number;
  };
  updatedAt: number;
};

type Action = {
  label: string;
  icon: typeof CheckCircle2Icon;
  next: FindingStatus;
};

// Status transitions offered per current status.
const ACTIONS: Record<FindingStatus, Action[]> = {
  open: [
    { label: "Acknowledge", icon: EyeIcon, next: "acknowledged" },
    { label: "Resolve", icon: CheckCircle2Icon, next: "resolved" },
  ],
  acknowledged: [
    { label: "Resolve", icon: CheckCircle2Icon, next: "resolved" },
    { label: "Reopen", icon: RotateCcwIcon, next: "open" },
  ],
  resolved: [{ label: "Reopen", icon: RotateCcwIcon, next: "open" }],
};

const FindingDetailView = ({ finding }: { finding: FindingDoc }) => {
  const update = useUpdateFindingStatus();
  const [pending, setPending] = useState<FindingStatus | null>(null);

  const transition = (next: FindingStatus, label: string) => {
    setPending(next);
    update({
      findingId: finding._id,
      projectId: finding.projectId,
      status: next,
    })
      .then(() => toast.success(`Finding ${label.toLowerCase()}d`))
      .catch((cause) =>
        toast.error("Could not update finding", {
          description:
            cause instanceof Error ? cause.message : "Please try again.",
        })
      )
      .finally(() => setPending(null));
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Badge variant={severityTone[finding.severity]}>
            {finding.severity}
          </Badge>
          <Badge variant={findingStatusTone[finding.status]}>
            {finding.status}
          </Badge>
          <span className="ml-auto text-[11px] text-muted-foreground/60">
            {relativeTime(finding.updatedAt)}
          </span>
        </div>
        <h2 className="font-semibold text-xl leading-tight tracking-tight">
          {finding.title}
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {finding.summary}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {ACTIONS[finding.status].map((action, index) => (
            <Button
              disabled={pending !== null}
              key={action.next}
              onClick={() => transition(action.next, action.label)}
              size="sm"
              variant={index === 0 ? "default" : "outline"}
            >
              <action.icon aria-hidden />
              {action.label}
            </Button>
          ))}
        </div>
      </div>

      {finding.recommendation ? (
        <Section className="bg-background" title="Recommendation">
          <div className="space-y-2">
            <p className="font-medium text-sm">
              {finding.recommendation.title}
            </p>
            <p className="whitespace-pre-wrap text-muted-foreground text-sm leading-relaxed">
              {finding.recommendation.body}
            </p>
          </div>
        </Section>
      ) : null}

      {finding.analysis ? (
        <Section
          actions={
            <SparklesIcon aria-hidden className="size-4 text-[#4E7D46]" />
          }
          title="AI analysis"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="font-medium text-sm">What this means</p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {finding.analysis.meaning}
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-medium text-sm">Next check</p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {finding.analysis.next}
              </p>
            </div>
            {finding.analysis.caveat ? (
              <div className="space-y-1.5">
                <p className="font-medium text-sm">Caveat</p>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {finding.analysis.caveat}
                </p>
              </div>
            ) : null}
            {finding.analysis.citations.length > 0 ? (
              <EvidenceList evidence={finding.analysis.citations} />
            ) : null}
          </div>
        </Section>
      ) : null}

      {finding.evidence.length > 0 ? (
        <Section className="-mt-4" title="Evidence">
          <EvidenceList evidence={finding.evidence} />
        </Section>
      ) : null}
    </div>
  );
};

const DetailSkeleton = () => (
  <div className="space-y-4">
    <Skeleton className="h-6 w-40" />
    <Skeleton className="h-8 w-full" />
    <Skeleton className="h-24 w-full rounded-xl" />
  </div>
);

export const FindingDetail = ({ findingId }: { findingId: Id<"findings"> }) => {
  const finding = useFinding(findingId);

  if (finding === undefined) {
    return <DetailSkeleton />;
  }

  return <FindingDetailView finding={finding as FindingDoc} />;
};
