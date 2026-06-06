"use client";

import type { Id } from "@workspace/api/model";
import { useParams } from "next/navigation";

import { RunDetail } from "@/components/runs/run-detail";

const Page = () => {
  const params = useParams<{ runId: string }>();

  return <RunDetail runId={params.runId as Id<"runs">} />;
};

export default Page;
