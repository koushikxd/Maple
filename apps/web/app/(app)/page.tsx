"use client";

import { Overview } from "@/components/dashboard/overview";
import { Skeleton } from "@/components/ui/skeleton";
import { UploadCard } from "@/components/upload/card";
import { useActiveProjectId, useProjectOverview } from "@/lib/api";

const steps = [
  {
    n: "01",
    title: "Parse artifact",
    body: "Runs, metrics, and time-series extracted from your k6, JMeter, or Gatling output.",
  },
  {
    n: "02",
    title: "Detect regressions",
    body: "p95 latency, throughput, and error rate compared against baselines. Anomalies flagged automatically.",
  },
  {
    n: "03",
    title: "Review findings",
    body: "Ranked findings with evidence citations and AI-written recommendations — ready in seconds.",
  },
];

const FirstRun = () => (
  <section className="flex min-h-full w-full items-center justify-center">
    <div className="flex w-full max-w-4xl items-center gap-20 py-12">
      <div className="flex min-w-0 flex-1 flex-col gap-10">
        <div className="space-y-3">
          <p className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
            Dashboard
          </p>
          <h1 className="font-semibold text-3xl tracking-tight">
            Start your first
            <br />
            analysis
          </h1>
          <p className="max-w-xs text-muted-foreground text-sm leading-relaxed">
            Upload a performance artifact. Cruize parses the result, detects
            regressions, and writes an actionable report.
          </p>
        </div>

        <div className="space-y-6">
          <p className="font-medium font-mono text-[10px] text-muted-foreground/30 uppercase tracking-widest">
            How it works
          </p>
          <div className="space-y-5">
            {steps.map(({ n, title, body }) => (
              <div className="flex items-start gap-4" key={n}>
                <span className="mt-0.5 w-5 shrink-0 font-mono text-[10px] text-muted-foreground/30">
                  {n}
                </span>
                <div className="space-y-0.5">
                  <p className="font-medium text-sm leading-5">{title}</p>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="w-full max-w-md shrink-0">
        <UploadCard />
      </div>
    </div>
  </section>
);

const DashboardSkeleton = () => (
  <div className="mx-auto w-full max-w-6xl space-y-6">
    <Skeleton className="h-10 w-48" />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder
        <Skeleton className="h-24 rounded-xl" key={i} />
      ))}
    </div>
    <div className="grid gap-4 lg:grid-cols-5">
      <Skeleton className="h-72 rounded-xl lg:col-span-3" />
      <Skeleton className="h-72 rounded-xl lg:col-span-2" />
    </div>
  </div>
);

const Page = () => {
  const projectId = useActiveProjectId();
  const overview = useProjectOverview(projectId);

  if (overview === undefined) {
    return <DashboardSkeleton />;
  }

  if (overview.runs.length === 0) {
    return <FirstRun />;
  }

  return <Overview overview={overview} />;
};

export default Page;
