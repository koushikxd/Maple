"use client";

import type { Id } from "@workspace/api/model";
import { useState } from "react";

import { FindingsList } from "@/components/dashboard/findings";
import { FindingsEmpty } from "@/components/empty/findings";
import { FindingDetail } from "@/components/findings/finding-detail";
import { ListSkeleton } from "@/components/shared/list-skeleton";
import { Section } from "@/components/shared/section";
import type { FindingStatus } from "@/components/shared/tone";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { useActiveProjectId, useFindings } from "@/lib/api";

const STATUSES: { value: FindingStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "resolved", label: "Resolved" },
];

const Inbox = ({
  findings,
  status,
  selectedId,
  onSelect,
}: {
  findings: ReturnType<typeof useFindings>;
  status: FindingStatus;
  selectedId: Id<"findings"> | null;
  onSelect: (id: Id<"findings">) => void;
}) => {
  if (findings === undefined) {
    return <ListSkeleton rows={6} />;
  }
  if (findings.length === 0) {
    if (status === "open") {
      return <FindingsEmpty />;
    }
    return (
      <p className="py-8 text-center text-muted-foreground text-sm">
        No {status} findings.
      </p>
    );
  }
  return (
    <FindingsList
      findings={findings}
      onSelect={(id) => onSelect(id as Id<"findings">)}
      selectedId={selectedId}
    />
  );
};

const Page = () => {
  const projectId = useActiveProjectId();
  const isMobile = useIsMobile();
  const [status, setStatus] = useState<FindingStatus>("open");
  const [selectedId, setSelectedId] = useState<Id<"findings"> | null>(null);

  const findings = useFindings({ projectId, status });

  const onTab = (next: string) => {
    setStatus(next as FindingStatus);
    setSelectedId(null);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-1">
        <p className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
          Workspace
        </p>
        <h1 className="font-semibold text-2xl tracking-tight">Findings</h1>
      </div>

      <Tabs onValueChange={onTab} value={status}>
        <TabsList>
          {STATUSES.map((s) => (
            <TabsTrigger key={s.value} value={s.value}>
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,22rem)_1fr]">
          <Section title="Inbox">
            <Inbox
              findings={findings}
              onSelect={setSelectedId}
              selectedId={selectedId}
              status={status}
            />
          </Section>

          {isMobile ? null : (
            <Section title="Detail">
              {selectedId ? (
                <FindingDetail findingId={selectedId} />
              ) : (
                <p className="py-16 text-center text-muted-foreground text-sm">
                  Select a finding to inspect it.
                </p>
              )}
            </Section>
          )}
        </div>
      </Tabs>

      {isMobile ? (
        <Sheet
          onOpenChange={(open) => {
            if (!open) {
              setSelectedId(null);
            }
          }}
          open={selectedId !== null}
        >
          <SheetContent className="w-full gap-0 overflow-auto sm:max-w-md">
            <SheetHeader className="border-foreground/[0.06] border-b">
              <SheetTitle>Finding</SheetTitle>
            </SheetHeader>
            <div className="p-4">
              {selectedId ? <FindingDetail findingId={selectedId} /> : null}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
};

export default Page;
