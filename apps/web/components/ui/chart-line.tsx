"use client";

import type { Variants } from "motion/react";
import { motion } from "motion/react";
import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

interface ChartLineIconProps extends HTMLAttributes<HTMLDivElement> {
  animate?: boolean;
  size?: number;
}

const VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
  },
  animate: {
    pathLength: [0, 1],
    opacity: [0, 1],
    transition: {
      delay: 0.15,
      duration: 0.3,
      opacity: { delay: 0.1 },
    },
  },
};

const ChartLineIcon = ({
  animate = false,
  className,
  size = 28,
  ...props
}: ChartLineIconProps) => (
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
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      <motion.path d="m7 13 3-3 4 4 5-5" variants={VARIANTS} />
    </motion.svg>
  </div>
);

ChartLineIcon.displayName = "ChartLineIcon";

export { ChartLineIcon };
