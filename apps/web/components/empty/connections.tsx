import { PlugIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

type ConnectionsEmptyProps = {
  action?: ReactNode;
};

export const ConnectionsEmpty = ({ action }: ConnectionsEmptyProps) => (
  <Empty role="status">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <PlugIcon aria-hidden />
      </EmptyMedia>
      <EmptyTitle>No connections</EmptyTitle>
      <EmptyDescription>
        Wire Prometheus or an APM to correlate infra metrics with each run.
      </EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);
