import { ActivityIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

type RunsEmptyProps = {
  action?: ReactNode;
};

export const RunsEmpty = ({ action }: RunsEmptyProps) => (
  <Empty role="status">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <ActivityIcon aria-hidden />
      </EmptyMedia>
      <EmptyTitle>No runs yet</EmptyTitle>
      <EmptyDescription>
        Upload a k6, JMeter, or Gatling artifact to record the first run.
      </EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);
