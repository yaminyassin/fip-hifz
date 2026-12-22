import { SCORING_FINGERPRINT_FIELDS, type EventEvaluationConfigV2 } from "./types";

/**
 * What does not affect a score. Everything else goes into `scoringFingerprint`,
 * which every score carries, and scores with another fingerprint do not count.
 * So leave a new property out of this list unless it only changes how things
 * look.
 */
const PRESENTATION_ONLY_KEYS = new Set(["label", "assetRef", "groupId"]);

function project(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(project);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record)) {
      if (PRESENTATION_ONLY_KEYS.has(key)) continue;
      out[key] = project(record[key]);
    }
    return out;
  }
  return value;
}

export function semanticProjection(
  config: Pick<EventEvaluationConfigV2, (typeof SCORING_FINGERPRINT_FIELDS)[number]>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of SCORING_FINGERPRINT_FIELDS) {
    out[field] = project(config[field]);
  }
  return out;
}

export type ConfigChangeKind =
  | "none"
  /** Labels/assets only. Existing scores stay valid; republish freely. */
  | "cosmetic"
  /** Weights, caps, bounds, rules, slots. Existing scores become stale. */
  | "semantic";

/** Compares the hashes, so both configs have to be stamped first. */
export function classifyConfigChange(
  published: Pick<EventEvaluationConfigV2, "contentHash" | "scoringFingerprint">,
  candidate: Pick<EventEvaluationConfigV2, "contentHash" | "scoringFingerprint">
): ConfigChangeKind {
  if (published.scoringFingerprint !== candidate.scoringFingerprint) {
    return "semantic";
  }
  if (published.contentHash !== candidate.contentHash) return "cosmetic";
  return "none";
}
