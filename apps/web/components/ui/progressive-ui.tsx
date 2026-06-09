"use client";

import { cn } from "@/lib/utils";

type Position = "top" | "bottom" | "left" | "right";

type ProgressiveBlurProps = {
  className?: string;
  position?: Position;
  blurLevels?: number[];
};

const DIRECTION: Record<Position, string> = {
  top: "to top",
  bottom: "to bottom",
  left: "to left",
  right: "to right",
};

const getMaskGradient = (
  position: Position,
  type: "first" | "middle" | "last",
  percentages?: { start: number; mid: number; end: number }
): string => {
  const direction = DIRECTION[position];

  switch (type) {
    case "first":
      return `linear-gradient(${direction}, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 12.5%, rgba(0,0,0,1) 25%, rgba(0,0,0,0) 37.5%)`;
    case "last":
      return `linear-gradient(${direction}, rgba(0,0,0,0) 87.5%, rgba(0,0,0,1) 100%)`;
    case "middle": {
      const { start, mid, end } = percentages!;
      return `linear-gradient(${direction}, rgba(0,0,0,0) ${start}%, rgba(0,0,0,1) ${mid}%, rgba(0,0,0,1) ${end}%, rgba(0,0,0,0) ${end + 12.5}%)`;
    }
    default:
      return "";
  }
};

const POSITION_CLASS: Record<Position, string> = {
  top: "top-0 inset-x-0",
  bottom: "bottom-0 inset-x-0",
  left: "left-0 inset-y-0",
  right: "right-0 inset-y-0",
};

export const ProgressiveBlur = ({
  className,
  position = "bottom",
  blurLevels = [0.5, 1, 2, 4, 8, 16, 32, 64],
}: ProgressiveBlurProps) => {
  const middleLayerCount = blurLevels.length - 2;
  const firstMask = getMaskGradient(position, "first");
  const lastMask = getMaskGradient(position, "last");
  return (
    <div
      className={cn(
        "pointer-events-none absolute z-10",
        POSITION_CLASS[position],
        className
      )}
    >
      <div
        className="absolute inset-0"
        style={{
          zIndex: 1,
          backdropFilter: `blur(${blurLevels[0]}px)`,
          WebkitBackdropFilter: `blur(${blurLevels[0]}px)`,
          maskImage: firstMask,
          WebkitMaskImage: firstMask,
        }}
      />

      {Array.from({ length: middleLayerCount }, (_, index) => {
        const blurIndex = index + 1;
        const maskGradient = getMaskGradient(position, "middle", {
          start: blurIndex * 12.5,
          mid: (blurIndex + 1) * 12.5,
          end: (blurIndex + 2) * 12.5,
        });

        return (
          <div
            className="absolute inset-0"
            key={blurIndex}
            style={{
              zIndex: index + 2,
              backdropFilter: `blur(${blurLevels[blurIndex]}px)`,
              WebkitBackdropFilter: `blur(${blurLevels[blurIndex]}px)`,
              maskImage: maskGradient,
              WebkitMaskImage: maskGradient,
            }}
          />
        );
      })}

      <div
        className="absolute inset-0"
        style={{
          zIndex: blurLevels.length,
          backdropFilter: `blur(${blurLevels.at(-1)}px)`,
          WebkitBackdropFilter: `blur(${blurLevels.at(-1)}px)`,
          maskImage: lastMask,
          WebkitMaskImage: lastMask,
        }}
      />
    </div>
  );
};
