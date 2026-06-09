"use client";

import { cn } from "@/lib/utils";

export type AgentType = "explorer" | "navigator" | "pioneer" | "voyager";

interface PixelDiscoBallProps {
  className?: string;
  type: AgentType;
}

const PALETTES: Record<AgentType, string[]> = {
  explorer: [
    "hsl(340, 100%, 95%)", // 0: Highlight / White
    "hsl(340, 100%, 78%)", // 1: Light pink
    "hsl(340, 100%, 65%)", // 2: Medium pink
    "hsl(340, 100%, 50%)", // 3: Bright pink
    "hsl(340, 100%, 38%)", // 4: Dark pink
    "hsl(340, 95%, 25%)", // 5: Very dark pink
    "hsl(340, 90%, 15%)", // 6: Deep shadow
  ],
  navigator: [
    "hsl(190, 100%, 95%)", // 0: Highlight
    "hsl(190, 100%, 78%)", // 1: Light cyan
    "hsl(195, 100%, 65%)", // 2: Medium cyan
    "hsl(195, 100%, 50%)", // 3: Bright cyan
    "hsl(200, 100%, 38%)", // 4: Dark blue
    "hsl(205, 95%, 25%)", // 5: Very dark blue
    "hsl(210, 90%, 15%)", // 6: Deep shadow
  ],
  pioneer: [
    "hsl(140, 100%, 95%)", // 0: Highlight
    "hsl(140, 100%, 78%)", // 1: Light green
    "hsl(142, 100%, 65%)", // 2: Medium green
    "hsl(145, 100%, 50%)", // 3: Bright green
    "hsl(150, 100%, 38%)", // 4: Dark green
    "hsl(155, 95%, 25%)", // 5: Very dark green
    "hsl(160, 90%, 15%)", // 6: Deep shadow
  ],
  voyager: [
    "hsl(35, 100%, 95%)", // 0: Highlight
    "hsl(35, 100%, 78%)", // 1: Light orange
    "hsl(30, 100%, 65%)", // 2: Medium orange
    "hsl(20, 100%, 50%)", // 3: Bright orange
    "hsl(15, 100%, 38%)", // 4: Dark orange
    "hsl(10, 95%, 25%)", // 5: Very dark red-orange
    "hsl(5, 90%, 15%)", // 6: Deep shadow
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
