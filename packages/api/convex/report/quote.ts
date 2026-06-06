import type { AnalysisResult, EvidencePack } from "./validators.report";

export type Narration = {
  challenge?: {
    summary: string;
    title: string;
  };
  citations: string[];
  recommendation?: NonNullable<AnalysisResult["recommendation"]>;
  summary?: AnalysisResult["summary"];
};

export type QuoteResult =
  | {
      accepted: true;
      data: Narration;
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

export const validateQuotes = (
  pack: EvidencePack,
  narration: Narration
): QuoteResult => {
  if (narration.citations.length === 0) {
    return { accepted: false };
  }

  const accepted = narration.citations.every((citation) =>
    pack.evidence.some((ref) => hasVerbatimCitation(ref.quote, citation))
  );

  return accepted
    ? {
        accepted: true,
        data: narration,
      }
    : { accepted: false };
};
