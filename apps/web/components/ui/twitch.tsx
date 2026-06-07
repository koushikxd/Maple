import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface TwitchIconProps extends HTMLAttributes<HTMLDivElement> {
  size?: number;
}

const TwitchIcon = ({ className, size = 28, ...props }: TwitchIconProps) => (
  <div className={cn(className)} {...props}>
    <svg
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M21 2H3v16h5v4l4-4h5l4-4V2z" />
      <path d="M11 11V7" />
      <path d="M16 11V7" />
    </svg>
  </div>
);

TwitchIcon.displayName = "TwitchIcon";

export { TwitchIcon };
