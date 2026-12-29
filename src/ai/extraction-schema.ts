import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "@/engine/money";
import { RuleSchema } from "@/engine/rules";

export const MAX_INSTRUCTION_CHARS = 10_000;
export const MAX_AGENTS_COUNT = 20;

export const AgentInstructionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name for each agent.")
    .max(80, "Agent name must be 80 characters or fewer."),
  instructions: z
    .string()
    .trim()
    .min(1, "Enter instructions for each agent."),
});

export type AgentInstructionInput = z.infer<typeof AgentInstructionSchema>;

export function totalAgentInstructionChars(
  agents: readonly Pick<AgentInstructionInput, "instructions">[],
): number {
  let total = 0;
  for (const agent of agents) {
    total += agent.instructions.length;
  }
  return total;
}

export const AgentListSchema = z
  .array(AgentInstructionSchema)
  .min(1, "Add at least one agent with instructions.")
  .max(MAX_AGENTS_COUNT, `At most ${MAX_AGENTS_COUNT} agents are supported.`)
  .superRefine((agents, ctx) => {
    const totalChars = totalAgentInstructionChars(agents);
    if (totalChars > MAX_INSTRUCTION_CHARS) {
      ctx.addIssue({
        code: "too_big",
        origin: "string",
        maximum: MAX_INSTRUCTION_CHARS,
        inclusive: true,
        message: `Total agent instructions must be ${MAX_INSTRUCTION_CHARS.toLocaleString()} characters or fewer.`,
      });
    }
    const seen = new Set<string>();
    agents.forEach((agent, index) => {
      if (seen.has(agent.name)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "name"],
          message: `Duplicate agent name "${agent.name}". Give each agent a unique name.`,
        });
      }
      seen.add(agent.name);
    });
  });

export const ExtractRequestSchema = z.object({
  agents: AgentListSchema,
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
});

export const RuleReadingSchema = z.object({
  label: z.string().trim().min(1).max(200),
  rule: RuleSchema,
});

export const ExtractedRuleSchema = z.object({
  agent: z.string().trim().min(1).max(80),
  quote: z.string().min(1),
  rule: RuleSchema,
  readings: z.array(RuleReadingSchema).max(4).default([]),
  notes: z.string().trim().max(500).optional(),
});

export const ExtractionResponseSchema = z.object({
  rules: z.array(ExtractedRuleSchema).max(30),
  unparsed: z.array(z.string().trim().min(1)).max(100),
});

export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;
export type RuleReading = z.infer<typeof RuleReadingSchema>;
export type ExtractedRule = z.infer<typeof ExtractedRuleSchema>;
export type ExtractionResponse = z.infer<typeof ExtractionResponseSchema>;
