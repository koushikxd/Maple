"use client";

import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

import { FindingsEmpty } from "@/components/empty/findings";
import { RunsEmpty } from "@/components/empty/runs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const DemoBanner = () => (
  <Alert>
    <InfoIcon aria-hidden />
    <AlertTitle>Demo view</AlertTitle>
    <AlertDescription>
      Authenticated project data lands with the Better Auth screens. This view
      shows the empty dashboard surface for the first PS-1 slice.
    </AlertDescription>
  </Alert>
);

export const Overview = () => (
  <div className="grid gap-4">
    <DemoBanner />
    <DashboardGrid
      findingsContent={<FindingsEmpty />}
      runsContent={<RunsEmpty />}
      trendContent={
        <p className="text-muted-foreground text-sm">
          Trend appears once a run lands.
        </p>
      }
    />
  </div>
);

type DashboardGridProps = {
  trendContent: ReactNode;
  findingsContent: ReactNode;
  runsContent: ReactNode;
};

const DashboardGrid = ({
  findingsContent,
  runsContent,
  trendContent,
}: DashboardGridProps) => (
  <div className="grid gap-4 lg:grid-cols-3">
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="font-heading">Latency trend</CardTitle>
        <CardDescription>
          Most recent run, first latency metric.
        </CardDescription>
      </CardHeader>
      <CardContent>{trendContent}</CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle className="font-heading">Open findings</CardTitle>
        <CardDescription>Regressions, anomalies, correlations.</CardDescription>
      </CardHeader>
      <CardContent>{findingsContent}</CardContent>
    </Card>
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle className="font-heading">Recent runs</CardTitle>
        <CardDescription>Last 10 runs across this project.</CardDescription>
      </CardHeader>
      <CardContent>{runsContent}</CardContent>
    </Card>
  </div>
);
