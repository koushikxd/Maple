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
  "/chat": "Chat",
  "/settings": "Settings",
};

export const Breadcrumbs = () => {
  const pathname = usePathname();
  const projects = useProjects();
  const { activeProjectId, activeProjectName } = useActiveProject();

  const projectName =
    projects?.find((project) => project._id === activeProjectId)?.name ??
    activeProjectName;
  const section = SECTION_LABELS[pathname] ?? "Dashboard";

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
