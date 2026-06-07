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
      <div className="p-3">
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
      <Section bodyClassName="p-2" placement="outside" title="All Runs">
        <Body runs={runs} />
      </Section>
    </div>
  );
};

export default Page;
