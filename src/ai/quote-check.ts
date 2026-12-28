import type {
  ExtractedRule,
  ExtractionResponse,
} from "./extraction-schema";

export interface RejectedExtractedRule {
  quote: string;
  rule: ExtractedRule["rule"];
  reason: string;
}

export interface QuoteCheckResult {
  accepted: ExtractedRule[];
  rejected: RejectedExtractedRule[];
  unparsed: string[];
}

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/**
 * Verifies every extracted rule's quote is a verbatim substring of the source text.
 * Any rule whose quote is absent from the source text is rejected.
 */
export function verifyExtractedQuotes(
  sourceText: string,
  extraction: ExtractionResponse,
): QuoteCheckResult {
  const normalizedSource = normalizeLineEndings(sourceText);
  const accepted: ExtractedRule[] = [];
  const rejected: RejectedExtractedRule[] = [];

  for (const item of extraction.rules) {
    const normalizedQuote = normalizeLineEndings(item.quote);
    if (
      normalizedQuote.length > 0 &&
      normalizedSource.includes(normalizedQuote)
    ) {
      accepted.push(item);
    } else {
      rejected.push({
        quote: item.quote,
        rule: item.rule,
        reason:
          "Rejected because the quote does not appear verbatim in the pasted instructions.",
      });
    }
  }

  return {
    accepted,
    rejected,
    unparsed: [...extraction.unparsed],
  };
}
