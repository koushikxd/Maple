"use client";

import type { Id } from "@workspace/api/model";
import { ChevronDownIcon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useGenerateReport, useReports } from "@/lib/api";
import { relativeTime } from "@/lib/format";

type RunRef = {
  _id: Id<"runs">;
  name: string;
  status: "processing" | "ready" | "failed";
  startedAt: number;
};

type GenerateReportButtonProps = {
  projectId: Id<"projects">;
  run: RunRef;
  /** Recent runs (desc by startedAt) — baseline candidates. */
  runs: readonly RunRef[];
};

export const GenerateReportButton = ({
  projectId,
  run,
  runs,
}: GenerateReportButtonProps) => {
  const router = useRouter();
  const generate = useGenerateReport();
  const reports = useReports(projectId);

  // Ready runs older than this one, most-recent first — valid baselines.
  const candidates = runs.filter(
    (candidate) =>
      candidate._id !== run._id &&
      candidate.status === "ready" &&
      candidate.startedAt < run.startedAt
  );

  const [baselineId, setBaselineId] = useState<Id<"runs"> | null>(
    candidates[0]?._id ?? null
  );
  const [pending, setPending] = useState(false);
  const seenRef = useRef<Set<string>>(new Set());
  const navigatedRef = useRef(false);

  // Navigate as soon as the freshly-created generating report shows up in the
  // reactive query (the action resolves only at pipeline end). The ref guards
  // against a second push once either path has navigated.
  useEffect(() => {
    if (!(pending && reports) || navigatedRef.current) {
      return;
    }
    const fresh = reports.find(
      (report) => report.runId === run._id && !seenRef.current.has(report._id)
    );
    if (fresh) {
      navigatedRef.current = true;
      setPending(false);
      router.push(`/reports/${fresh._id}`);
    }
  }, [pending, reports, run._id, router]);

  const effectiveBaseline = baselineId ?? candidates[0]?._id ?? null;
  const disabled = candidates.length === 0;

  const onGenerate = () => {
    if (!effectiveBaseline || pending) {
      return;
    }
    seenRef.current = new Set(
      (reports ?? [])
        .filter((report) => report.runId === run._id)
        .map((report) => report._id)
    );
    setPending(true);
    toast.loading("Generating report…", { id: "generate-report" });

    generate({ projectId, runId: run._id, baselineIds: [effectiveBaseline] })
      .then((started) => {
        toast.success("Report ready", { id: "generate-report" });
        if (!navigatedRef.current) {
          navigatedRef.current = true;
          router.push(`/reports/${started.reportId}`);
        }
      })
      .catch((cause) => {
        setPending(false);
        toast.error("Report failed", {
          id: "generate-report",
          description:
            cause instanceof Error ? cause.message : "Could not generate.",
        });
      });
  };

  const button = (
    <ButtonGroup>
      <Button disabled={disabled || pending} onClick={onGenerate} size="sm">
        {pending ? <Spinner /> : <SparklesIcon aria-hidden />}
        Generate report
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={disabled || pending}>
          <Button size="icon-sm" variant="outline">
            <ChevronDownIcon aria-hidden />
            <span className="sr-only">Choose baseline</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Baseline run</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            onValueChange={(value) => setBaselineId(value as Id<"runs">)}
            value={effectiveBaseline ?? undefined}
          >
            {candidates.map((candidate) => (
              <DropdownMenuRadioItem key={candidate._id} value={candidate._id}>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{candidate.name}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {relativeTime(candidate.startedAt)}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );

  if (disabled) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span>{button}</span>
        </TooltipTrigger>
        <TooltipContent>
          No earlier ready run to use as a baseline yet.
        </TooltipContent>
      </Tooltip>
    );
  }

  return button;
};
