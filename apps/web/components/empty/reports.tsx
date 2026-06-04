import { FileTextIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

type ReportsEmptyProps = {
  action?: ReactNode;
};

export const ReportsEmpty = ({ action }: ReportsEmptyProps) => (
  <Empty role="status">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <FileTextIcon aria-hidden />
      </EmptyMedia>
      <EmptyTitle>No reports yet</EmptyTitle>
      <EmptyDescription>
        Reports appear after a run finishes analysing against a baseline.
      </EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);
