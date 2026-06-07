"use client";

import type { Id } from "@workspace/api/model";
import { ChevronDownIcon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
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

const MIN_BASELINES = 1;
const MAX_BASELINES = 8;
// Auto-select the most recent few earlier runs so the one-click path produces a
// higher-confidence verdict (the worker is more decisive with several baselines)
// without the user opening the override dropdown.
const DEFAULT_BASELINES = 3;

const getDefaultBaselines = (candidates: readonly RunRef[]): Id<"runs">[] =>
  candidates.slice(0, DEFAULT_BASELINES).map((candidate) => candidate._id);

export const GenerateReportButton = ({
  projectId,
  run,
  runs,
}: GenerateReportButtonProps) => {
  const router = useRouter();
  const generate = useGenerateReport();
  const reports = useReports(projectId);

  // Ready runs older than this one, most-recent first — valid baselines.
  const candidates = useMemo(
    () =>
      runs.filter(
        (candidate) =>
          candidate._id !== run._id &&
          candidate.status === "ready" &&
          candidate.startedAt < run.startedAt
      ),
    [run._id, run.startedAt, runs]
  );

  const [baselineIds, setBaselineIds] = useState<Id<"runs">[]>(
    getDefaultBaselines(candidates)
  );
  const [pending, setPending] = useState(false);
  const seenRef = useRef<Set<string>>(new Set());
  const navigatedRef = useRef(false);

  useEffect(() => {
    const ids = new Set(candidates.map((candidate) => candidate._id));

    setBaselineIds((selected) => {
      const kept = selected.filter((id) => ids.has(id)).slice(0, MAX_BASELINES);

      return kept.length >= MIN_BASELINES
        ? kept
        : getDefaultBaselines(candidates);
    });
  }, [candidates]);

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

  const hasEnoughCandidates = candidates.length >= MIN_BASELINES;
  const canGenerate =
    hasEnoughCandidates && baselineIds.length >= MIN_BASELINES;

  const toggleBaseline = (id: Id<"runs">) => {
    setBaselineIds((selected) => {
      if (selected.includes(id)) {
        return selected.filter((selectedId) => selectedId !== id);
      }

      return selected.length >= MAX_BASELINES ? selected : [...selected, id];
    });
  };

  const onGenerate = () => {
    if (!canGenerate || pending) {
      return;
    }
    seenRef.current = new Set(
      (reports ?? [])
        .filter((report) => report.runId === run._id)
        .map((report) => report._id)
    );
    setPending(true);
    toast.loading("Generating report…", { id: "generate-report" });

    generate({ projectId, runId: run._id, baselineIds })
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
      <Button disabled={!canGenerate || pending} onClick={onGenerate} size="sm">
        {pending ? <Spinner /> : <SparklesIcon aria-hidden />}
        Generate report
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={!hasEnoughCandidates || pending}>
          <Button
            aria-label="Choose baselines"
            size="icon-sm"
            variant="outline"
          >
            <ChevronDownIcon aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>
            Compare against · {baselineIds.length}/{MAX_BASELINES}
          </DropdownMenuLabel>
          {candidates.map((candidate) => (
            <DropdownMenuCheckboxItem
              checked={baselineIds.includes(candidate._id)}
              disabled={
                !baselineIds.includes(candidate._id) &&
                baselineIds.length >= MAX_BASELINES
              }
              key={candidate._id}
              onCheckedChange={() => toggleBaseline(candidate._id)}
              onSelect={(event) => event.preventDefault()}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{candidate.name}</span>
                <span className="text-[11px] text-muted-foreground">
                  {relativeTime(candidate.startedAt)}
                </span>
              </span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );

  if (!hasEnoughCandidates) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span>{button}</span>
        </TooltipTrigger>
        <TooltipContent>
          At least {MIN_BASELINES} earlier ready{" "}
          {MIN_BASELINES === 1 ? "run is" : "runs are"} required.
        </TooltipContent>
      </Tooltip>
    );
  }

  return button;
};
