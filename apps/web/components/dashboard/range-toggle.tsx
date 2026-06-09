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
    className="gap-0.5 rounded-lg border border-border/50 bg-muted p-[3px]"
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
        className="h-6 rounded-md border-none px-3.5 font-medium text-muted-foreground text-xs transition-colors hover:text-foreground data-[state=on]:bg-background data-[state=on]:text-foreground"
        key={option.value}
        value={option.value}
      >
        {option.label}
      </ToggleGroupItem>
    ))}
  </ToggleGroup>
);
