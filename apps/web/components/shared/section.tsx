import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SectionProps = {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  placement?: "inside" | "outside";
};

export const Section = ({
  title,
  actions,
  children,
  className,
  bodyClassName,
  placement = "inside",
}: SectionProps) => {
  if (placement === "outside") {
    return (
      <section className={cn("space-y-2", className)}>
        <div className="flex min-h-8 items-center justify-between gap-3 px-1">
          <h2 className="font-semibold text-base tracking-tight">{title}</h2>
          {actions ? (
            <div className="flex items-center gap-2">{actions}</div>
          ) : null}
        </div>
        <div
          className={cn(
            "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
            bodyClassName
          )}
        >
          {children}
        </div>
      </section>
    );
  }

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
        className
      )}
    >
      <header className="flex h-12 items-center justify-between gap-3 border-foreground/[0.06] border-b px-5">
        <p className="font-medium font-mono text-muted-foreground text-xs uppercase tracking-[0.18em]">
          {title}
        </p>
        {actions ? (
          <div className="flex items-center gap-2">{actions}</div>
        ) : null}
      </header>
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
};
