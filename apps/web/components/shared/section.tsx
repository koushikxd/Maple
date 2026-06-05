import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type SectionProps = {
  /** Mono uppercase micro-label rendered in the header. */
  title: string;
  /** Optional right-aligned controls (buttons, dropdowns, links). */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Override padding on the body region (defaults to `p-5`). */
  bodyClassName?: string;
};

/**
 * The shared card surface for every list/detail block: a `rounded-xl` panel with
 * a `ring-1 ring-foreground/10` edge and a mono uppercase micro-label header —
 * matches the visual grammar established in the dashboard hero.
 */
export const Section = ({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: SectionProps) => (
  <section
    className={cn(
      "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
      className
    )}
  >
    <header className="flex h-11 items-center justify-between gap-3 border-foreground/[0.06] border-b px-5">
      <p className="font-medium font-mono text-[10px] text-muted-foreground/40 uppercase tracking-widest">
        {title}
      </p>
      {actions ? (
        <div className="flex items-center gap-2">{actions}</div>
      ) : null}
    </header>
    <div className={cn("p-5", bodyClassName)}>{children}</div>
  </section>
);
