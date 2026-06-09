"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DashboardRange } from "@/lib/api";

const OPTIONS: { value: DashboardRange; label: string }[] = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "all", label: "All" },
];

type RangeToggleProps = {
  value: DashboardRange;
  onChange: (value: DashboardRange) => void;
};

export const RangeToggle = ({ value, onChange }: RangeToggleProps) => (
  <ToggleGroup
    className="gap-0.5 rounded-lg border border-border/40 bg-muted/70 p-[3px]"
    onValueChange={(next) => {
      if (next) {
        onChange(next as DashboardRange);
      }
    }}
    size="sm"
    spacing={0}
    type="single"
    value={value}
    variant="default"
  >
    {OPTIONS.map((option) => (
      <ToggleGroupItem
        className="h-6 rounded-md border-none px-3.5 font-medium font-mono text-muted-foreground text-xs transition-all duration-200 hover:text-foreground data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:data-[state=on]:bg-elevated dark:data-[state=on]:shadow-[0_1px_3px_rgba(0,0,0,0.3)]"
        key={option.value}
        value={option.value}
      >
        {option.label}
      </ToggleGroupItem>
    ))}
  </ToggleGroup>
);
