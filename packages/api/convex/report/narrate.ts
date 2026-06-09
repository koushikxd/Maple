"use node";

import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { v } from "convex/values";
import { z } from "zod";
import { internalAction } from "@/_generated/server";
import { type FindingNarration, validateFindingQuotes } from "./finding";
import {
  type AnalysisFinding,
  type AnalysisResult,
  analysisResult,
  type EvidencePack,
  evidencePack,
} from "./validators.report";

const MODEL_ENV = "CRUIZE_MASTRA_MODEL";
const DEFAULT_MODEL = "gpt-5.4-mini";
const KEY_ENV = "OPENAI_API_KEY";

const SYSTEM_PROMPT = `<role>
You are Cruize's finding analyst. You add a concise QA-focused explanation to one deterministic finding from a performance analysis report.
</role>

<input_format>
The user turn contains a <finding> element with the deterministic title, summary, severity, type, and optional recommendation, followed by an <evidence> element of <ref> entries. Each <ref> carries attributes (kind, id, label, and optional service/endpoint/method context). The text between its opening tag and </ref> is a verbatim evidence quote, the only text you may cite.
</input_format>

<task>
Enrich the finding by writing:
- meaning: one or two sentences explaining what the deterministic finding means to a QA tester
- next: one focused investigation step for what to inspect first
- caveat: one skeptical note when evidence is thin, ambiguous, or only correlational
- citations: verbatim substrings copied from the text inside <ref> blocks that support the explanation
</task>

<method>
Before writing any field, reason silently over the finding and evidence: identify which <ref> quotes support the deterministic finding, pick the exact substrings you will cite, and confirm each appears verbatim inside a <ref> block. Then write the fields. Do not reveal this reasoning. Emit only the schema fields.
</method>

<rules>
1. Use only facts present in the finding and Evidence Pack. Never invent metrics, percentiles, service names, hosts, pods, namespaces, deployment facts, owners, or endpoints.
2. Do not change or challenge the deterministic severity, type, verdict, metric comparison, or status.
3. Citations must be copied verbatim, character-for-character, from the text inside a <ref> block. Do not paraphrase, abbreviate, reformat, or include the surrounding tags.
4. Describe likely correlation, not proven causation. Say "correlated with" or "coincided with", not "caused by".
5. If evidence is too thin to support a specific next check, state that in caveat instead of guessing.
6. Keep meaning, next, and caveat short. The finding row remains the source of truth.
</rules>

<style>
Write meaning, next, and caveat in plain, direct prose a QA tester would use. No em-dashes and no semicolons: use periods or commas. Avoid filler openers and throat-clearing. State the next check outright.
</style>

<output_format>
Return only the structured fields: meaning, next, caveat, citations.
Do not include prose outside the schema fields.
</output_format>`;

const findingSchema = z.object({
  meaning: z.string().min(1),
  next: z.string().min(1),
  caveat: z.string().min(1).nullable(),
  citations: z.array(z.string().min(1)).min(1),
});

const attr = (value: string) => value.replace(/[\n\r"]/g, " ").trim();

const formatPack = (finding: AnalysisFinding, pack: EvidencePack): string => {
  const recommendation = finding.recommendation
    ? `\n  <recommendation title="${attr(finding.recommendation.title)}">${finding.recommendation.body}</recommendation>`
    : "";
  const refs = pack.evidence
    .map((ref) => {
      const context = ref.labels
        ? [
            ref.labels.service && `service="${attr(ref.labels.service)}"`,
            ref.labels.endpoint && `endpoint="${attr(ref.labels.endpoint)}"`,
            ref.labels.method && `method="${attr(ref.labels.method)}"`,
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

      return `  <ref ${attrs}>\n${ref.quote}\n  </ref>`;
    })
    .join("\n");

  return `<finding severity="${finding.severity}" type="${finding.type}">
  <title>${finding.title}</title>
  <summary>${finding.summary}</summary>${recommendation}
</finding>

<evidence>
${refs}
</evidence>`;
};

const generateFinding = async (
  finding: AnalysisFinding,
  pack: EvidencePack
): Promise<FindingNarration | null> => {
  if (!process.env[KEY_ENV]?.trim()) {
    return null;
  }

  try {
    const { output } = await generateText({
      model: openai(process.env[MODEL_ENV]?.trim() || DEFAULT_MODEL),
      output: Output.object({ schema: findingSchema }),
      providerOptions: {
        openai: {
          serviceTier: "priority",
          promptCacheKey: "maple-finding-v1",
        },
      },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `${formatPack(finding, pack)}\n\nEnrich this finding. Copy each citation verbatim from the text between a <ref> tag and its </ref>. Return only the structured fields.`,
        },
      ],
    });

    return {
      meaning: output.meaning,
      next: output.next,
      ...(output.caveat === null ? {} : { caveat: output.caveat }),
      citations: output.citations,
    };
  } catch (cause) {
    console.error("finding enrichment generateText failed", cause);
    return null;
  }
};

export const enrich = internalAction({
  args: {
    result: analysisResult,
    packs: v.array(evidencePack),
  },
  returns: analysisResult,
  handler: async (_ctx, args): Promise<AnalysisResult> => {
    const findings = await Promise.all(
      args.result.findings.map(async (finding, index) => {
        const pack = args.packs[index];

        if (pack === undefined || pack.evidence.length === 0) {
          return finding;
        }

        const narration = await generateFinding(finding, pack);

        if (!narration) {
          return finding;
        }

        const validated = validateFindingQuotes(pack, narration, Date.now());

        if (!validated.accepted) {
          console.error("finding enrichment rejected: quote validation failed");
          return finding;
        }

        return {
          ...finding,
          analysis: validated.data,
        };
      })
    );

    return {
      ...args.result,
      findings,
    };
  },
});
