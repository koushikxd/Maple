import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import {
  Database,
  Gauge,
  GitBranch,
  Terminal,
  TriangleAlert,
} from "lucide-react";

export function baseOptions(): BaseLayoutProps {
  return {
    githubUrl: "https://github.com/cruizers/cruizing-stuff",
    links: [
      {
        active: "nested-url",
        icon: <Gauge />,
        text: "Start",
        url: "/docs",
      },
      {
        active: "nested-url",
        icon: <GitBranch />,
        text: "Architecture",
        url: "/docs/architecture",
      },
      {
        active: "nested-url",
        icon: <Database />,
        text: "Database",
        url: "/docs/database",
      },
      {
        active: "nested-url",
        icon: <Terminal />,
        text: "CLI",
        url: "/docs/cli",
      },
      {
        active: "nested-url",
        icon: <TriangleAlert />,
        text: "Status",
        url: "/docs/backend-gaps",
      },
    ],
    nav: {
      title: (
        <span className="inline-flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-md border border-fd-primary/30 bg-fd-primary font-semibold text-fd-primary-foreground text-xs">
            C
          </span>
          <span>Maple</span>
        </span>
      ),
      transparentMode: "top",
      url: "/docs",
    },
    themeSwitch: {
      mode: "light-dark-system",
    },
  };
}
