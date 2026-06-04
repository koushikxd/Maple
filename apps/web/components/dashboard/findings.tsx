"use client";

import { formatDistanceToNow } from "date-fns";
import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
  ItemTitle,
} from "@/components/ui/item";

type FindingRow = {
  _id: string;
  severity: "low" | "medium" | "high" | "critical";
  summary: string;
  title: string;
  updatedAt: number;
};

type FindingsListProps = {
  findings: readonly FindingRow[];
};

const SEVERITY_TONE: Record<
  FindingRow["severity"],
  "secondary" | "default" | "destructive"
> = {
  low: "secondary",
  medium: "default",
  high: "destructive",
  critical: "destructive",
};

export const FindingsList = ({ findings }: FindingsListProps) => {
  const [resolving, setResolving] = useState<string | null>(null);

  const resolve = (findingId: string) => {
    setResolving(findingId);
    window.setTimeout(() => {
      setResolving(null);
    }, 250);
  };

  return (
    <ItemGroup>
      {findings.map((finding) => (
        <Item key={finding._id} variant="outline">
          <ItemContent>
            <ItemHeader>
              <Badge variant={SEVERITY_TONE[finding.severity]}>
                {finding.severity}
              </Badge>
              <ItemTitle>{finding.title}</ItemTitle>
            </ItemHeader>
            <ItemDescription>{finding.summary}</ItemDescription>
            <p className="text-muted-foreground text-xs">
              Updated{" "}
              {formatDistanceToNow(finding.updatedAt, { addSuffix: true })}
            </p>
          </ItemContent>
          <ItemActions>
            <Button
              disabled={resolving === finding._id}
              onClick={() => resolve(finding._id)}
              size="sm"
              variant="ghost"
            >
              <CheckIcon aria-hidden />
              Resolve
            </Button>
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  );
};
