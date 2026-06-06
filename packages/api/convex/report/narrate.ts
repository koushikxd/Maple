"use node";

import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import { internalAction } from "@/_generated/server";
import { applyAgentData, withFallbackStep } from "./apply.report";
import { type Narration, validateQuotes } from "./quote";
import {
  type AnalysisResult,
  analysisResult,
  type EvidencePack,
  evidencePack,
} from "./validators.report";

const MODEL_ENV = "CRUIZE_MASTRA_MODEL";
const DEFAULT_MODEL = "gpt-5.4-mini";
const KEY_ENV = "OPENAI_API_KEY";

// Static system prompt. OpenAI applies automatic prefix caching (there are no
// cache_control markers) once a prompt's static prefix exceeds ~1024 tokens, so
// this block stays byte-identical and first while the dynamic Evidence Pack goes
// in the user turn, keeping the cacheable prefix stable across every narration.
const SYSTEM_PROMPT = `<role>
You are Cruize's report narrator. You produce the human-readable layer of a performance analysis report from a bounded Evidence Pack assembled by the deterministic analysis engine.
</role>

<input_format>
The user turn contains a <report> element with the deterministic verdict and summary, followed by an <evidence> element of <ref> entries. Each <ref> carries attributes (kind, id, label, and optional service/endpoint/method/host context). The text between its opening tag and </ref> is a verbatim evidence quote, the only text you may cite.
</input_format>

<task>
Narrate the report by writing:
- summary: a headline (one sentence) and body (2 to 4 sentences) describing what the analysis found
- recommendation: an actionable title and body for what the engineer should do next
- challenge: a skeptic's title and summary that pushes back on or qualifies the deterministic verdict where the evidence is ambiguous, sparse, or only correlational
- citations: verbatim substrings copied from the text inside <ref> blocks that support your narrative

You must populate at least citations. The other fields are optional but strongly preferred when the Evidence Pack contains sufficient data.
</task>

<method>
Before writing any field, reason silently over the evidence: identify which <ref> quotes support the verdict, pick the exact substrings you will cite, and confirm each appears verbatim inside a <ref> block. Then write the fields. Do not reveal this reasoning. Emit only the schema fields.
</method>

<rules>
1. Use only facts present in the Evidence Pack. Never invent metrics, percentiles, service names, hosts, pods, namespaces, or deployment facts.
2. Every non-trivial factual claim in summary or recommendation must be supported by a citation.
3. Citations must be copied verbatim, character-for-character, from the text inside a <ref> block. Do not paraphrase, abbreviate, reformat, or include the surrounding tags.
4. Describe likely correlation, not proven causation. Say "correlated with" or "coincided with", not "caused by".
5. The challenge field is for genuine skepticism: flag thin evidence, ambiguous signals, or alternative explanations. Do not manufacture doubt when the evidence is clear.
6. If the Evidence Pack has too little data to support a claim, omit that field rather than guessing.
</rules>

<style>
Write the summary, recommendation, and challenge in plain, direct prose an engineer would write. No em-dashes and no semicolons: use periods or commas. Avoid filler openers and throat-clearing. State findings outright.
</style>

<output_format>
Return only the structured fields: summary, recommendation, challenge, citations.
Do not include prose outside the schema fields.
</output_format>`;

const narrationSchema = z.object({
  summary: z
    .object({
      headline: z.string().min(1),
      body: z.string().min(1),
    })
    .optional(),
  recommendation: z
    .object({
      title: z.string().min(1),
      body: z.string().min(1),
    })
    .optional(),
  challenge: z
    .object({
      title: z.string().min(1),
      summary: z.string().min(1),
    })
    .optional(),
  citations: z.array(z.string().min(1)).min(1),
});

// XML-style attribute value: single line, no quotes. These are model-facing
// hints (labels/ids), never the citation source, so light sanitizing is safe.
const attr = (value: string) => value.replace(/[\n\r"]/g, " ").trim();

// Render the Evidence Pack for the user turn. The quote, the only text the
// model must copy verbatim, is placed raw and unescaped between <ref> tags, so
// what the model sees is byte-for-byte what validateQuotes matches against
// (validation runs on ref.quote, not on this serialization). Assembly-time
// fields the narrator cannot use (budget, highlight positions) are omitted.
const formatEvidencePack = (pack: EvidencePack): string => {
  const recommendation = pack.recommendation
    ? `\n  <recommendation title="${attr(pack.recommendation.title)}">${pack.recommendation.body}</recommendation>`
    : "";

  const refs = pack.evidence
    .map((ref) => {
      const context = ref.labels
        ? [
            ref.labels.service && `service="${attr(ref.labels.service)}"`,
            ref.labels.endpoint && `endpoint="${attr(ref.labels.endpoint)}"`,
            ref.labels.method && `method="${attr(ref.labels.method)}"`,
            ref.labels.host && `host="${attr(ref.labels.host)}"`,
          ]
            .filter(Boolean)
            .join(" ")
        : "";
      const attrs = [
        `kind="${ref.kind}"`,
        `id="${ref.id}"`,
        `label="${attr(ref.label)}"`,
        context,
      ]
        .filter(Boolean)
        .join(" ");
      // Quote on its own lines, unescaped. Copy citations from exactly this.
      return `  <ref ${attrs}>\n${ref.quote}\n  </ref>`;
    })
    .join("\n");

  return `<report verdict="${pack.verdict}">
  <summary headline="${attr(pack.summary.headline)}">${pack.summary.body}</summary>${recommendation}
</report>

<evidence>
${refs}
</evidence>`;
};

const generateNarration = async (
  pack: EvidencePack
): Promise<Narration | null> => {
  if (!process.env[KEY_ENV]?.trim()) {
    return null;
  }

  try {
    const { output } = await generateText({
      model: openai(process.env[MODEL_ENV]?.trim() || DEFAULT_MODEL),
      output: Output.object({ schema: narrationSchema }),
      providerOptions: {
        openai: {
          serviceTier: "priority",
          promptCacheKey: "cruize-narrate-v1",
        },
      },
      messages: [
        {
          role: "system",
          content: SYSTEM_PROMPT,
        },
        {
          role: "user",
          content: `${formatEvidencePack(pack)}\n\nNarrate this report. Copy each citation verbatim from the text between a <ref> tag and its </ref>. Return only the structured fields.`,
        },
      ],
    });

    return output;
  } catch {
    return null;
  }
};

export const narrate = internalAction({
  args: {
    result: analysisResult,
    pack: evidencePack,
  },
  returns: analysisResult,
  handler: async (_ctx, args): Promise<AnalysisResult> => {
    const narration = await generateNarration(args.pack);

    if (!narration) {
      return withFallbackStep(args.result);
    }

    const validated = validateQuotes(args.pack, narration);

    return validated.accepted
      ? applyAgentData(args.result, validated.data)
      : withFallbackStep(args.result);
  },
});
