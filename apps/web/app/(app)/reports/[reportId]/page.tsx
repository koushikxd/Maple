"use client";

import type { Id } from "@workspace/api/model";
import { useParams } from "next/navigation";

import { ReportDetail } from "@/components/reports/report-detail";

const Page = () => {
  const params = useParams<{ reportId: string }>();

  return <ReportDetail reportId={params.reportId as Id<"reports">} />;
};

export default Page;
