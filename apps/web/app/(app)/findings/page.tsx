"use client";

import type { Id } from "@workspace/api/model";
import { BookmarkCheckIcon, CheckCircle2Icon, ScanEyeIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { FindingsList } from "@/components/dashboard/findings";
import { FindingsEmpty } from "@/components/empty/findings";
import { FindingDetail } from "@/components/findings/finding-detail";
import { ListSkeleton } from "@/components/shared/list-skeleton";
import { Section } from "@/components/shared/section";
import type { FindingStatus } from "@/components/shared/tone";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
    if (status === "open") return <FindingsEmpty />;
    if (status === "acknowledged") {
      return (
        <Empty role="status">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookmarkCheckIcon aria-hidden />
            </EmptyMedia>
            <EmptyTitle>Nothing acknowledged yet</EmptyTitle>
            <EmptyDescription>
              Findings you mark as acknowledged will appear here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }
    return (
      <Empty role="status">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CheckCircle2Icon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No resolved findings</EmptyTitle>
          <EmptyDescription>
            Findings you resolve will be archived here for reference.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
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

  // Auto-open the most-recent finding on desktop so the detail pane is never
  // empty on arrival. An explicit click (`selectedId`) always wins; switching
  // tabs resets it to null, falling back to the first row of the new list.
  const autoSelectId = isMobile
    ? null
    : ((findings?.[0]?._id ?? null) as Id<"findings"> | null);
  const detailId = selectedId ?? autoSelectId;

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-6">
      <h1 className="font-semibold text-2xl tracking-tight">Findings</h1>

      <Tabs
        className="flex min-h-0 flex-1 flex-col"
        onValueChange={onTab}
        value={status}
      >
        <TabsList className="rounded-2xl border-0 bg-white py-5 dark:bg-[#181818]">
          {STATUSES.map((s) => (
            <TabsTrigger className="py-4" key={s.value} value={s.value}>
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="mt-2 grid min-h-0 flex-1 gap-4 md:grid-cols-[minmax(0,22rem)_1fr]">
          <Section
            bodyClassName="no-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
            className="flex min-h-0 flex-col pb-5"
            title="Inbox"
          >
            <AnimatePresence mode="wait">
              <motion.div
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                className="flex h-full flex-col"
                exit={{
                  opacity: 0,
                  y: -4,
                  filter: "blur(2px)",
                  pointerEvents: "none",
                }}
                initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
                key={status}
                transition={{ duration: 0.2 }}
              >
                <Inbox
                  findings={findings}
                  onSelect={setSelectedId}
                  selectedId={detailId}
                  status={status}
                />
              </motion.div>
            </AnimatePresence>
          </Section>

          {isMobile ? null : (
            <Section
              bodyClassName="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
              className="flex min-h-0 flex-col"
              title="Detail"
            >
              <AnimatePresence mode="wait">
                <motion.div
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  className="flex h-full flex-col"
                  exit={{
                    opacity: 0,
                    y: -4,
                    filter: "blur(2px)",
                    pointerEvents: "none",
                  }}
                  initial={{ opacity: 0, y: 4, filter: "blur(2px)" }}
                  key={detailId ?? "empty"}
                  transition={{ duration: 0.2 }}
                >
                  {detailId ? (
                    <FindingDetail findingId={detailId} />
                  ) : (
                    <Empty role="status">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <ScanEyeIcon aria-hidden />
                        </EmptyMedia>
                        <EmptyTitle>Nothing selected</EmptyTitle>
                        <EmptyDescription>
                          Pick a finding from the inbox to see its full detail
                          and timeline.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}
                </motion.div>
              </AnimatePresence>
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
