"use client";

import type { Variants } from "motion/react";
import { motion } from "motion/react";
import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

interface MessageCircleCheckIconProps extends HTMLAttributes<HTMLDivElement> {
  animate?: boolean;
  size?: number;
}

const CHECK_VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
    transition: {
      duration: 0.3,
    },
  },
  animate: {
    pathLength: [0, 1],
    opacity: [0, 1],
    transition: {
      pathLength: { duration: 0.4, ease: "easeInOut" },
      opacity: { duration: 0.4, ease: "easeInOut" },
    },
  },
};

const MessageCircleCheckIcon = ({
  animate = false,
  className,
  size = 28,
  ...props
}: MessageCircleCheckIconProps) => (
  <div className={cn(className)} {...props}>
    <motion.svg
      animate={animate ? "animate" : "normal"}
      fill="none"
      height={size}
      initial="normal"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />
      <motion.path d="m9 12 2 2 4-4" variants={CHECK_VARIANTS} />
    </motion.svg>
  </div>
);

MessageCircleCheckIcon.displayName = "MessageCircleCheckIcon";

export { MessageCircleCheckIcon };
