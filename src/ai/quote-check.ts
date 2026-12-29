import type {
  AgentInstructionInput,
  ExtractedRule,
  ExtractionResponse,
} from "./extraction-schema";

export interface RejectedExtractedRule {
  agent: string;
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
 * Verifies every extracted rule belongs to one of the submitted agents and that
 * its quote appears verbatim inside THAT agent's own instructions (never another agent's).
 */
export function verifyExtractedQuotes(
  agents: readonly AgentInstructionInput[],
  extraction: ExtractionResponse,
): QuoteCheckResult {
  const instructionsByAgent = new Map<string, string>();
  for (const agent of agents) {
    instructionsByAgent.set(
      agent.name.trim(),
      normalizeLineEndings(agent.instructions),
    );
  }

  const accepted: ExtractedRule[] = [];
  const rejected: RejectedExtractedRule[] = [];

  for (const item of extraction.rules) {
    const agentName = item.agent.trim();
    const agentText = instructionsByAgent.get(agentName);
    if (agentText === undefined) {
      rejected.push({
        agent: agentName,
        quote: item.quote,
        rule: item.rule,
        reason:
          "Rejected because the rule's agent does not match any provided agent name.",
      });
      continue;
    }

    const normalizedQuote = normalizeLineEndings(item.quote);
    if (normalizedQuote.length > 0 && agentText.includes(normalizedQuote)) {
      accepted.push({
        ...item,
        agent: agentName,
        rule: {
          ...item.rule,
          source: agentName,
        },
        readings: item.readings.map((reading) => ({
          ...reading,
          rule: {
            ...reading.rule,
            source: agentName,
          },
        })),
      });
    } else {
      rejected.push({
        agent: agentName,
        quote: item.quote,
        rule: item.rule,
        reason: `Rejected because the quote does not appear verbatim in ${agentName}'s instructions.`,
      });
    }
  }

  return {
    accepted,
    rejected,
    unparsed: [...extraction.unparsed],
  };
}
