/** Values supported by `gpt-5-mini` (`reasoning_effort` in Chat Completions). */
export type ReasoningEffort = "minimal" | "low" | "medium" | "high";

export const DEFAULT_REASONING_EFFORT: ReasoningEffort = "medium";

const LEGACY_TO_SUPPORTED: Record<string, ReasoningEffort> = {
  none: "minimal",
  minimal: "minimal",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "high",
};

export function normalizeReasoningEffort(value: unknown): ReasoningEffort {
  if (typeof value !== "string") return DEFAULT_REASONING_EFFORT;
  return LEGACY_TO_SUPPORTED[value] ?? DEFAULT_REASONING_EFFORT;
}
