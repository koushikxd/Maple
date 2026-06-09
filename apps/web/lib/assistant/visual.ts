import { z } from "zod";

export const chatVisualRangeSchema = z.enum(["7d", "30d", "all"]);

export const chatVisualSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("performanceTrend"),
    range: chatVisualRangeSchema.default("30d"),
  }),
  z.object({
    kind: z.literal("verdictMix"),
    range: chatVisualRangeSchema.default("30d"),
  }),
  z.object({
    kind: z.literal("throughput"),
    range: chatVisualRangeSchema.default("30d"),
  }),
  z.object({
    kind: z.literal("recentRuns"),
    limit: z.number().int().min(1).max(10).default(5),
    range: chatVisualRangeSchema.default("30d"),
  }),
]);

export const chatVisualResultSchema = z.object({
  visual: chatVisualSchema,
});

export type ChatVisual = z.infer<typeof chatVisualSchema>;
