import type { AnalysisFinding, EvidencePack } from "./validators.report";

export type FindingNarration = {
  meaning: string;
  next: string;
  caveat?: string;
  citations: string[];
};

export type FindingQuoteResult =
  | {
      accepted: true;
      data: NonNullable<AnalysisFinding["analysis"]>;
    }
  | {
      accepted: false;
    };

const DIGIT_PATTERN = /\d/;

const isDigit = (value: string | undefined) =>
  value !== undefined && DIGIT_PATTERN.test(value);

const hasVerbatimCitation = (quote: string, citation: string) => {
  if (quote.length === 0 || citation.length === 0) {
    return false;
  }

  const index = quote.indexOf(citation);

  if (index === -1) {
    return false;
  }

  const before = quote.at(index - 1);
  const after = quote.at(index + citation.length);
  const startsInsideNumber = isDigit(citation.at(0)) && isDigit(before);
  const endsInsideNumber = isDigit(citation.at(-1)) && isDigit(after);

  return !(startsInsideNumber || endsInsideNumber);
};

const getCitationEvidence = (
  pack: EvidencePack,
  citations: string[]
): NonNullable<AnalysisFinding["analysis"]>["citations"] => {
  const evidence: NonNullable<AnalysisFinding["analysis"]>["citations"] = [];
  const seen = new Set<string>();

  for (const citation of citations) {
    const ref = pack.evidence.find((item) =>
      hasVerbatimCitation(item.quote, citation)
    );

    if (ref === undefined) {
      return [];
    }

    const { labels: _labels, quote: _quote, ...item } = ref;
    const key = `${item.kind}:${item.id}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    evidence.push(item);
  }

  return evidence;
};

export const validateFindingQuotes = (
  pack: EvidencePack,
  narration: FindingNarration,
  now: number
): FindingQuoteResult => {
  if (narration.citations.length === 0) {
    return { accepted: false };
  }

  const citations = getCitationEvidence(pack, narration.citations);

  if (citations.length === 0) {
    return { accepted: false };
  }

  return {
    accepted: true,
    data: {
      meaning: narration.meaning,
      next: narration.next,
      ...(narration.caveat === undefined ? {} : { caveat: narration.caveat }),
      citations,
      generatedAt: now,
    },
  };
};
