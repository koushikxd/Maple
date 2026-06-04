import { Skeleton } from "@/components/ui/skeleton";

export const RunsSkeleton = () => (
  <div className="grid gap-2" data-slot="runs-skeleton">
    {[0, 1, 2, 3].map((row) => (
      <Skeleton className="h-9 w-full" key={row} />
    ))}
  </div>
);

export const FindingsSkeleton = () => (
  <div className="grid gap-3" data-slot="findings-skeleton">
    {[0, 1, 2].map((row) => (
      <div className="grid gap-2" key={row}>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-full" />
      </div>
    ))}
  </div>
);

export const TrendSkeleton = () => (
  <Skeleton className="h-48 w-full" data-slot="trend-skeleton" />
);
