import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type ListSkeletonProps = {
  /** Number of placeholder rows (default 4). */
  rows?: number;
  className?: string;
};

/** Placeholder rows shown while a list query is `undefined` (loading). */
export const ListSkeleton = ({ rows = 4, className }: ListSkeletonProps) => (
  <div className={cn("space-y-2.5", className)}>
    {Array.from({ length: rows }, (_, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
      <div className="flex items-center gap-3" key={i}>
        <Skeleton className="h-9 flex-1 rounded-lg" />
      </div>
    ))}
  </div>
);
