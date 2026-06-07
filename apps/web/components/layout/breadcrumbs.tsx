"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useActiveProject } from "@/components/providers/active-project";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useProjects } from "@/lib/api";

const SECTION_LABELS: Record<string, string> = {
  "/": "Dashboard",
  "/runs": "Runs",
  "/reports": "Reports",
  "/findings": "Findings",
  "/chat": "Chat",
};

const sectionLabel = (pathname: string): string => {
  if (SECTION_LABELS[pathname]) return SECTION_LABELS[pathname];
  const prefix = Object.keys(SECTION_LABELS).find(
    (k) => k !== "/" && pathname.startsWith(`${k}/`)
  );
  return prefix ? (SECTION_LABELS[prefix] ?? "Dashboard") : "Dashboard";
};

export const Breadcrumbs = () => {
  const pathname = usePathname();
  const projects = useProjects();
  const { activeProjectId, activeProjectName } = useActiveProject();

  const projectName =
    projects?.find((project) => project._id === activeProjectId)?.name ??
    activeProjectName;
  const section = sectionLabel(pathname);

  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem className="hidden sm:inline-flex">
          <BreadcrumbLink asChild>
            <Link href="/">{projectName}</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator className="hidden sm:inline-flex" />
        <BreadcrumbItem>
          <BreadcrumbPage>{section}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
};
