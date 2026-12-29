import type { GiveawayRule } from "@/engine/rules";

export const MAX_INSTRUCTION_CHARS = 10_000;
export const MAX_AGENTS_COUNT = 20;

export interface AgentInstructionInput {
  name: string;
  instructions: string;
}

export interface RuleReading {
  label: string;
  rule: GiveawayRule;
}

export interface ExtractedRule {
  agent: string;
  quote: string;
  rule: GiveawayRule;
  readings: RuleReading[];
  notes?: string;
}

export interface RejectedExtractedRule {
  agent: string;
  quote: string;
  rule: GiveawayRule;
  reason: string;
}

export function totalAgentInstructionChars(
  agents: readonly Pick<AgentInstructionInput, "instructions">[],
): number {
  let total = 0;
  for (const agent of agents) {
    total += agent.instructions.length;
  }
  return total;
}
