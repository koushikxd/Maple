"use client";

import { RunsTable } from "@/components/dashboard/runs";
import { RunsEmpty } from "@/components/empty/runs";
import { ListSkeleton } from "@/components/shared/list-skeleton";
import { Section } from "@/components/shared/section";
import { UploadDialog } from "@/components/upload/dialog";
import { useActiveProjectId, useRecentRuns } from "@/lib/api";

const Body = ({ runs }: { runs: ReturnType<typeof useRecentRuns> }) => {
  if (runs === undefined) {
    return (
      <div className="p-3">
        <ListSkeleton rows={6} />
      </div>
    );
  }
  if (runs.length === 0) {
    return (
      <div className="flex flex-1 p-3">
        <RunsEmpty action={<UploadDialog />} />
      </div>
    );
  }
  return <RunsTable runs={runs} />;
};

const Page = () => {
  const projectId = useActiveProjectId();
  const runs = useRecentRuns(projectId);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="font-semibold text-2xl tracking-tight">Runs</h1>
      </div>
      <Section
        bodyClassName="flex min-h-0 flex-1 flex-col p-2"
        className="flex min-h-[26rem] flex-col"
        title="All Runs"
      >
        <Body runs={runs} />
      </Section>
    </div>
  );
};

export default Page;
