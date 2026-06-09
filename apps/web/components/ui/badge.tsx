import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-4xl border px-2 py-0.5 font-medium text-xs transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "border-red-500/20 bg-red-50 text-red-700 focus-visible:ring-red-500/20 dark:border-red-900/40 dark:bg-[#251415] dark:text-[#e28a8c] dark:focus-visible:ring-red-950/40 [a]:hover:bg-red-100 dark:[a]:hover:bg-[#2f1a1b]",
        success:
          "border-emerald-500/20 bg-emerald-50 text-emerald-700 focus-visible:ring-emerald-500/20 dark:border-[#22482f]/60 dark:bg-[#132c1c] dark:text-[#8fcd97] dark:focus-visible:ring-emerald-950/40 [a]:hover:bg-emerald-100 dark:[a]:hover:bg-[#183623]",
        warning:
          "border-amber-500/20 bg-amber-50 text-amber-700 focus-visible:ring-amber-500/20 dark:border-[#422c20]/60 dark:bg-[#251a14] dark:text-[#d6a78f] dark:focus-visible:ring-amber-950/40 [a]:hover:bg-amber-100 dark:[a]:hover:bg-[#2f2119]",
        info: "border-blue-500/20 bg-blue-50 text-blue-700 focus-visible:ring-blue-500/20 dark:border-[#233857]/60 dark:bg-[#172337] dark:text-[#8fb0d7] dark:focus-visible:ring-blue-950/40 [a]:hover:bg-blue-100 dark:[a]:hover:bg-[#1e2d45]",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "border-transparent hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "border-transparent text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function Badge({
  className,
  variant = "default",
  asChild = false,
  children,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  if (asChild) {
    return (
      <Comp
        className={cn(badgeVariants({ variant }), className)}
        data-slot="badge"
        data-variant={variant}
        {...props}
      >
        {children}
      </Comp>
    );
  }

  return (
    <Comp
      className={cn(badgeVariants({ variant }), className)}
      data-slot="badge"
      data-variant={variant}
      {...props}
    >
      {children}
    </Comp>
  );
}

export { Badge, badgeVariants };
