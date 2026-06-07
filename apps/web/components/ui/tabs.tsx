"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { LayoutGroup, motion } from "motion/react";
import { Tabs as TabsPrimitive } from "radix-ui";
import type * as React from "react";
import { useId } from "react";

import { cn } from "@/lib/utils";

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const id = useId();

  return (
    <LayoutGroup id={id}>
      <TabsPrimitive.Root
        className={cn(
          "group/tabs flex gap-2 data-horizontal:flex-col",
          className
        )}
        data-orientation={orientation}
        data-slot="tabs"
        {...props}
      />
    </LayoutGroup>
  );
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground data-[variant=line]:rounded-none group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col",
  {
    variants: {
      variant: {
        default: "border border-border/50 bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function TabsList({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      className={cn(tabsListVariants({ variant }), className)}
      data-slot="tabs-list"
      data-variant={variant}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger asChild {...props}>
      <TabsTriggerInner className={className}>{children}</TabsTriggerInner>
    </TabsPrimitive.Trigger>
  );
}

const TabsTriggerInner = ({
  className,
  children,
  "data-state": dataState,
  ref,
  ...props
}: React.ComponentProps<"button"> & { "data-state"?: string } & {
  ref?: React.Ref<HTMLButtonElement>;
}) => {
  const isActive = dataState === "active";
  return (
    <button
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 py-1 font-medium text-muted-foreground text-sm transition-colors hover:text-foreground focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        "data-[state=active]:text-foreground",
        className
      )}
      data-state={dataState}
      ref={ref}
      {...props}
    >
      {isActive && (
        <motion.span
          className="absolute inset-0 z-0 rounded-md bg-background shadow-sm group-data-[variant=line]/tabs-list:hidden"
          layoutId="tabs-active-bg"
          transition={{ type: "spring", bounce: 0, duration: 0.25 }}
        />
      )}
      {isActive && (
        <motion.span
          className="absolute inset-x-0 bottom-[-5px] z-0 hidden h-0.5 bg-foreground group-data-horizontal/tabs:group-data-[variant=line]/tabs-list:block group-data-vertical/tabs:group-data-[variant=line]/tabs-list:hidden"
          layoutId="tabs-active-line"
          transition={{ type: "spring", bounce: 0, duration: 0.25 }}
        />
      )}
      {isActive && (
        <motion.span
          className="absolute inset-y-0 -right-1 z-0 hidden w-0.5 bg-foreground group-data-vertical/tabs:group-data-[variant=line]/tabs-list:block"
          layoutId="tabs-active-line-vertical"
          transition={{ type: "spring", bounce: 0, duration: 0.25 }}
        />
      )}
      <span className="relative z-10">{children}</span>
    </button>
  );
};
TabsTriggerInner.displayName = "TabsTriggerInner";

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn("flex-1 text-sm outline-none", className)}
      data-slot="tabs-content"
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants };
