"use client";

import { Overview } from "@/components/dashboard/overview";
import { useActiveProjectId } from "@/lib/api";

const Page = () => {
  const projectId = useActiveProjectId();

  return <Overview projectId={projectId} />;
};

export default Page;
