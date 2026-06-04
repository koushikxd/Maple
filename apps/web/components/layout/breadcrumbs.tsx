"use client";

import { HomeIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useMemo } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

import { NAV } from "./nav";

type Crumb = {
  label: string;
  href: string;
};

const flatNav = NAV.flatMap((group) => group.items);

const labelFor = (segment: string, href: string) => {
  const match = flatNav.find((item) => item.href === href);
  if (match) {
    return match.label;
  }
  return segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
};

const buildCrumbs = (pathname: string): Crumb[] => {
  if (pathname === "/") {
    return [{ label: "Home", href: "/" }];
  }
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: Crumb[] = [{ label: "Home", href: "/" }];
  let acc = "";
  for (const segment of segments) {
    acc += `/${segment}`;
    crumbs.push({ label: labelFor(segment, acc), href: acc });
  }
  return crumbs;
};

export const Breadcrumbs = () => {
  const pathname = usePathname();
  const crumbs = useMemo(() => buildCrumbs(pathname), [pathname]);
  const lastIndex = crumbs.length - 1;

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {crumbs.map((crumb, index) => {
          const last = index === lastIndex;
          const isHome = crumb.label === "Home";

          return (
            <Fragment key={crumb.href}>
              <BreadcrumbItem className={last ? "" : "hidden sm:inline-flex"}>
                {last ? (
                  <BreadcrumbPage className="flex items-center gap-1.5">
                    {isHome && <HomeIcon className="size-4" />}
                    {crumb.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link
                      className="flex items-center gap-1.5"
                      href={crumb.href}
                    >
                      {isHome && <HomeIcon className="size-4" />}
                      {crumb.label}
                    </Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {last ? null : (
                <BreadcrumbSeparator className="hidden sm:inline-flex" />
              )}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
};
