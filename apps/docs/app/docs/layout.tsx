import { DocsLayout } from "fumadocs-ui/layouts/docs";
import type { ReactNode } from "react";

import { baseOptions } from "@/lib/layout";
import { source } from "@/lib/source";

const sidebarBanner = (
  <a
    className="not-prose block rounded-lg border border-fd-border bg-fd-secondary/70 p-3 text-sm transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
    href="/docs/backend-gaps"
  >
    <span className="block font-medium text-fd-muted-foreground text-xs uppercase">
      Current slice
    </span>
    <span className="mt-1 block font-medium">
      Uploaded k6 evidence to cited report
    </span>
    <span className="mt-1 block text-fd-muted-foreground text-xs">
      See verified backend gaps
    </span>
  </a>
);

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      containerProps={{ className: "cruize-docs-shell" }}
      sidebar={{
        banner: sidebarBanner,
        defaultOpenLevel: 1,
      }}
      tree={source.getPageTree()}
      {...baseOptions()}
    >
      {children}
    </DocsLayout>
  );
}
