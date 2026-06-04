"use client";

import { MotionConfig, motion } from "motion/react";
import Image from "next/image";

const TAGLINE =
  "Drop a load test, get answers. Cruize turns raw performance runs into clear, actionable insight.";

const STATS = [
  { label: "p50", value: "86" },
  { label: "p95", value: "142" },
  { label: "p99", value: "210" },
];

// Periodic latency stream — v(i) repeats every PERIOD so the scroll loops
// seamlessly. Math.sin at module load is deterministic → hydration-safe.
const PERIOD = 14;
const ONE = Array.from(
  { length: PERIOD },
  (_, i) =>
    150 +
    34 * Math.sin((2 * Math.PI * i) / PERIOD) +
    16 * Math.sin((4 * Math.PI * i) / PERIOD + 1.2) +
    8 * Math.sin((6 * Math.PI * i) / PERIOD + 0.5)
);
const STREAM = Array.from(
  { length: PERIOD * 2 + 1 },
  (_, k) => ONE[k % PERIOD] ?? 150
);

const VW = 260;
const VH = 76;
const PAD = 12;
const STEP = VW / PERIOD;
const SMIN = Math.min(...ONE);
const SMAX = Math.max(...ONE);
const sx = (k: number) => k * STEP;
const sy = (v: number) =>
  PAD + (1 - (v - SMIN) / (SMAX - SMIN)) * (VH - PAD * 2);

// Stepped (step-after) path → blocky/pixel feel while staying real data viz.
const STREAM_LINE = STREAM.reduce((d, v, k) => {
  if (k === 0) {
    return `M ${sx(0)} ${sy(v)}`;
  }
  const prev = STREAM[k - 1] ?? v;
  return `${d} L ${sx(k)} ${sy(prev)} L ${sx(k)} ${sy(v)}`;
}, "");
const STREAM_AREA = `${STREAM_LINE} L ${sx(STREAM.length - 1)} ${VH} L 0 ${VH} Z`;

const LOOP = (duration: number) => ({
  duration,
  ease: "easeInOut" as const,
  repeat: Number.POSITIVE_INFINITY,
});

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } },
};
const item = {
  hidden: { opacity: 0, y: 14 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 220, damping: 28 },
  },
} as const;

const DitherField = () => (
  <div
    aria-hidden
    className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(255,255,255,0.12)_1px,transparent_1.6px)] [background-size:7px_7px] [mask-image:radial-gradient(ellipse_75%_70%_at_50%_45%,black,transparent_80%)]"
  />
);

const Scanline = () => (
  <motion.div
    animate={{ top: "115%" }}
    aria-hidden
    className="pointer-events-none absolute inset-x-0 h-32 bg-gradient-to-b from-transparent via-white/[0.05] to-transparent"
    initial={{ top: "-20%" }}
    transition={{
      duration: 7,
      ease: "linear",
      repeat: Number.POSITIVE_INFINITY,
    }}
  />
);

const Glow = () => (
  <motion.div
    animate={{ opacity: [0.35, 0.6, 0.35], scale: [1, 1.1, 1] }}
    aria-hidden
    className="pointer-events-none absolute top-1/3 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-white/[0.05] blur-3xl"
    initial={{ opacity: 0.35, scale: 1 }}
    transition={LOOP(9)}
  />
);

const StreamChart = () => (
  <div className="relative h-20 [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
    <motion.div
      animate={{ transform: ["translateX(0%)", "translateX(-50%)"] }}
      className="h-full w-[200%] will-change-transform"
      initial={{ transform: "translateX(0%)" }}
      transition={{
        duration: 12,
        ease: "linear",
        repeat: Number.POSITIVE_INFINITY,
      }}
    >
      <svg
        aria-hidden
        className="h-full w-full"
        preserveAspectRatio="none"
        viewBox={`0 0 ${VW * 2} ${VH}`}
      >
        <defs>
          <linearGradient id="stream-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgb(245 245 245)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="rgb(245 245 245)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={STREAM_AREA} fill="url(#stream-fill)" />
        <path
          d={STREAM_LINE}
          fill="none"
          stroke="rgb(245 245 245)"
          strokeLinejoin="round"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </motion.div>

    <div
      aria-hidden
      className="absolute inset-y-2 right-[7%] w-px bg-gradient-to-b from-transparent via-white/15 to-transparent"
    />
    <motion.span
      animate={{ opacity: [1, 0.3, 1], scale: [1, 1.4, 1] }}
      aria-hidden
      className="absolute top-1/2 right-[7%] size-2 translate-x-1/2 -translate-y-1/2 rounded-full bg-neutral-50 shadow-[0_0_8px_2px_rgba(245,245,245,0.3)]"
      transition={LOOP(1.8)}
    />
  </div>
);

const MetricCard = () => (
  <div className="w-full rounded-2xl border border-white/10 bg-white/[0.02] p-6 shadow-2xl shadow-black/40 ring-1 ring-white/5 backdrop-blur-sm">
    <div className="flex items-center justify-between">
      <span className="font-mono text-[11px] text-neutral-500 uppercase tracking-widest">
        Response time
      </span>
      <span className="flex items-center gap-1.5 font-mono text-[11px] text-neutral-500">
        <motion.span
          animate={{ opacity: [1, 0.25, 1] }}
          className="size-1.5 rounded-full bg-emerald-400/80"
          transition={LOOP(1.8)}
        />
        live
      </span>
    </div>

    <div className="mt-2 flex items-baseline gap-2">
      <span className="font-mono font-semibold text-4xl tabular-nums tracking-tight">
        142
      </span>
      <span className="text-neutral-500 text-sm">ms</span>
      <span className="ml-auto rounded-full bg-neutral-50/10 px-2 py-0.5 font-mono text-[11px] text-neutral-300">
        −18%
      </span>
    </div>

    <div className="mt-4">
      <StreamChart />
    </div>

    <div className="mt-5 grid grid-cols-3 gap-3 border-white/10 border-t pt-4">
      {STATS.map((stat) => (
        <div className="flex flex-col gap-1" key={stat.label}>
          <span className="font-mono text-[10px] text-neutral-600 uppercase tracking-widest">
            {stat.label}
          </span>
          <span className="font-mono text-neutral-200 text-sm tabular-nums">
            {stat.value}
            <span className="ml-0.5 text-neutral-500 text-xs">ms</span>
          </span>
        </div>
      ))}
    </div>
  </div>
);

export const BrandPanel = () => (
  // reducedMotion="user" disables transform/position loops for users who opt
  // out, while keeping initial markup identical on server + client.
  <MotionConfig reducedMotion="user">
    <div className="relative hidden overflow-hidden border-white/10 border-r bg-black px-14 text-neutral-50 lg:flex lg:flex-col lg:items-center lg:justify-center">
      <DitherField />
      <Glow />
      <Scanline />

      <motion.div
        animate={{ opacity: 1, scale: 1 }}
        className="absolute top-8 left-8"
        initial={{ opacity: 0, scale: 0.9 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <div className="relative size-[72px] overflow-hidden rounded-xl ring-1 ring-white/10">
          <Image
            alt="Cruize"
            className="object-contain [image-rendering:pixelated]"
            fill
            priority
            sizes="72px"
            src="/logo.jpeg"
          />
        </div>
      </motion.div>

      <motion.div
        animate="show"
        className="relative flex w-full max-w-md flex-col gap-10"
        initial="hidden"
        variants={container}
      >
        <motion.div className="flex flex-col gap-3.5" variants={item}>
          <span className="font-mono text-[11px] text-neutral-500 uppercase tracking-[0.28em]">
            Performance Intelligence
          </span>
          <h2 className="font-heading font-semibold text-5xl tracking-tight">
            Cruize
          </h2>
          <p className="max-w-sm text-balance text-neutral-400 text-sm leading-relaxed">
            {TAGLINE}
          </p>
        </motion.div>

        <motion.div variants={item}>
          <MetricCard />
        </motion.div>
      </motion.div>
    </div>
  </MotionConfig>
);
