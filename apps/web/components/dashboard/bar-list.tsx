"use client";

import { cn } from "@/lib/utils";

const SEGMENTS = Array.from({ length: 30 }, (_, i) => `segment-${i}`);

export type BarItem = {
  key: string;
  label: string;
  value: number;
  color: string;
};

export const BarList = ({
  items,
  total,
  className,
  segmented = false,
}: {
  items: BarItem[];
  total?: number;
  className?: string;
  segmented?: boolean;
}) => {
  const max = Math.max(1, ...items.map((item) => item.value));
  const denom = total ?? items.reduce((sum, item) => sum + item.value, 0);

  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((item) => {
        const pct = denom > 0 ? Math.round((item.value / denom) * 100) : 0;
        return (
          <li className="space-y-1.5" key={item.key}>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-muted-foreground">
                {item.label}
              </span>
              <span className="flex shrink-0 items-baseline gap-2">
                <span className="font-medium font-mono tabular-nums">
                  {item.value}
                </span>
                <span className="w-8 text-right font-mono text-muted-foreground text-xs tabular-nums">
                  {pct}%
                </span>
              </span>
            </div>
            {segmented ? (
              <div className="flex gap-1 py-0.5">
                {SEGMENTS.map((segment, i) => {
                  const isActive = i < Math.round((pct * 30) / 100);
                  return (
                    <div
                      className="h-4 w-1 rounded-[1px] transition-colors"
                      key={segment}
                      style={{
                        backgroundColor: item.color,
                        opacity: isActive ? 1 : 0.2,
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(item.value / max) * 100}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export const BreakdownEmpty = ({ message }: { message: string }) => (
  <div className="flex min-h-[8rem] items-center justify-center text-muted-foreground text-sm">
    {message}
  </div>
);
