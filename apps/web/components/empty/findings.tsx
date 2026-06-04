import { InboxIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

type FindingsEmptyProps = {
  action?: ReactNode;
};

export const FindingsEmpty = ({ action }: FindingsEmptyProps) => (
  <Empty role="status">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <InboxIcon aria-hidden />
      </EmptyMedia>
      <EmptyTitle>No open findings</EmptyTitle>
      <EmptyDescription>
        Regressions and correlated signals will land here as reports complete.
      </EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);
