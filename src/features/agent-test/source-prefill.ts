import type { RuleDraft } from "./rule-draft";

const HASH_PREFIX = "#sources=";

/**
 * Encodes source names into a client-only URL hash fragment so merchant source names
 * are never sent to the server in HTTP query strings (D-34).
 */
export function buildAgentTestSourcesHref(sources: readonly string[]): string {
  const unique = Array.from(
    new Set(sources.map((s) => s.trim()).filter((s) => s.length > 0)),
  );
  if (unique.length === 0) {
    return "/agent-test";
  }
  const encoded = unique.map((s) => encodeURIComponent(s)).join(",");
  return `/agent-test${HASH_PREFIX}${encoded}`;
}

export function parseSourcesFromHash(hash: string): string[] {
  if (!hash.startsWith(HASH_PREFIX)) {
    return [];
  }
  const raw = hash.slice(HASH_PREFIX.length);
  if (!raw) {
    return [];
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    try {
      const decoded = decodeURIComponent(part).trim();
      if (decoded.length > 0 && !seen.has(decoded)) {
        seen.add(decoded);
        result.push(decoded);
      }
    } catch {
      // Ignore malformed URI encoding safely
    }
  }
  return result;
}

/**
 * Creates incomplete rule drafts with ONLY the source name and an ID filled in.
 * Deliberately leaves fixedAmountText and event BLANK — never guesses amounts or events (Task 4.4).
 */
export function createPrefilledSourceDrafts(
  sources: readonly string[],
): RuleDraft[] {
  return sources.map((source, idx) => {
    const cleanId =
      source
        .toUpperCase()
        .replace(/[^A-Z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "") || `RULE_${idx + 1}`;
    return {
      id: cleanId,
      source,
      type: "discount",
      amountKind: "fixed",
      fixedAmountText: "",
      percentText: "",
      maxAmountText: "",
      event: "",
      maxUsesText: "1",
      minPriceText: "",
      blockedBy: [],
      mustBePaid: false,
      upTo: false,
    };
  });
}
