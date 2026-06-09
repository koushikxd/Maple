"use client";

import type { AgentMode } from "@/lib/agent/mode";
import { cn } from "@/lib/utils";

interface PixelDiscoBallProps {
  className?: string;
  type: AgentMode;
}

const PALETTES: Record<AgentMode, string[]> = {
  scout: [
    "hsl(340, 100%, 95%)", // 0: Highlight / White
    "hsl(340, 100%, 78%)", // 1: Light pink
    "hsl(340, 100%, 65%)", // 2: Medium pink
    "hsl(340, 100%, 50%)", // 3: Bright pink
    "hsl(340, 100%, 38%)", // 4: Dark pink
    "hsl(340, 95%, 25%)", // 5: Very dark pink
    "hsl(340, 90%, 15%)", // 6: Deep shadow
  ],
  sage: [
    "hsl(260, 100%, 96%)", // 0: Highlight
    "hsl(260, 100%, 82%)", // 1: Light violet
    "hsl(262, 92%, 72%)", // 2: Medium violet
    "hsl(263, 85%, 58%)", // 3: Bright violet
    "hsl(265, 75%, 42%)", // 4: Deep violet
    "hsl(266, 70%, 28%)", // 5: Very dark violet
    "hsl(268, 65%, 16%)", // 6: Deep shadow
  ],
  pulse: [
    "hsl(185, 100%, 96%)", // 0: Highlight
    "hsl(185, 100%, 80%)", // 1: Light cyan
    "hsl(188, 95%, 68%)", // 2: Medium cyan
    "hsl(190, 90%, 50%)", // 3: Bright cyan
    "hsl(193, 88%, 36%)", // 4: Deep cyan
    "hsl(196, 82%, 24%)", // 5: Very dark cyan
    "hsl(200, 78%, 14%)", // 6: Deep shadow
  ],
  scribe: [
    "hsl(50, 100%, 96%)", // 0: Highlight
    "hsl(48, 100%, 80%)", // 1: Light gold
    "hsl(45, 96%, 64%)", // 2: Medium gold
    "hsl(42, 92%, 48%)", // 3: Bright gold
    "hsl(38, 88%, 34%)", // 4: Deep gold
    "hsl(34, 82%, 22%)", // 5: Very dark gold
    "hsl(30, 78%, 12%)", // 6: Deep shadow
  ],
};

const DISCO_MATRIX = [
  [3, 4, 2, 1, 0, 1, 2, 3],
  [4, 2, 1, 0, 0, 1, 3, 4],
  [2, 1, 0, 1, 2, 2, 4, 5],
  [1, 0, 2, 3, 3, 4, 5, 6],
  [2, 1, 3, 4, 4, 5, 6, 6],
  [3, 2, 4, 5, 5, 6, 6, 5],
  [4, 3, 5, 6, 6, 5, 4, 3],
  [4, 4, 5, 5, 5, 4, 3, 2],
];

const PIXELS = DISCO_MATRIX.flatMap((row, r) =>
  row.map((colorIndex, c) => ({
    key: `pixel-${r}-${c}`,
    x: c,
    y: r,
    colorIndex,
  }))
);

export const PixelDiscoBall = ({ type, className }: PixelDiscoBallProps) => {
  const palette = PALETTES[type];
  const clipId = `circle-clip-${type}`;

  return (
    <svg
      className={cn("size-6 shrink-0 select-none rounded-full", className)}
      style={{ imageRendering: "pixelated" }}
      viewBox="0 0 8 8"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="4" cy="4" r="4" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {PIXELS.map((pixel) => (
          <rect
            fill={palette[pixel.colorIndex]}
            height={1}
            key={pixel.key}
            width={1}
            x={pixel.x}
            y={pixel.y}
          />
        ))}
      </g>
    </svg>
  );
};
