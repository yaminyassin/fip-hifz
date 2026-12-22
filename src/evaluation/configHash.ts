import { semanticProjection } from "./configSemantics";
import {
  CANONICAL_CONFIG_HASH_FIELDS,
  SCORING_FINGERPRINT_FIELDS,
  type EventEvaluationConfigV2,
} from "./types";

/** The same text for the same value, whatever the order of its keys. */
export function canonicalStringify(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    // No prototype, so that a "__proto__" key is hashed like any other.
    const out = Object.create(null) as Record<string, unknown>;
    for (const key of sortedKeys) {
      out[key] = canonicalize(record[key]);
    }
    return out;
  }
  return value;
}

/** Everything but `contentHash` and `provisionedAt`. */
export function extractCanonicalHashInput(
  config: Pick<
    EventEvaluationConfigV2,
    (typeof CANONICAL_CONFIG_HASH_FIELDS)[number]
  >
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of CANONICAL_CONFIG_HASH_FIELDS) {
    out[field] = config[field];
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** See docs/migrations/phase-1-evaluation-model.md, section 2. */
export async function computeConfigContentHash(
  config: Pick<
    EventEvaluationConfigV2,
    (typeof CANONICAL_CONFIG_HASH_FIELDS)[number]
  >
): Promise<string> {
  const canonicalInput = extractCanonicalHashInput(config);
  return sha256Hex(canonicalStringify(canonicalInput));
}

/**
 * Covers only what affects a score, see configSemantics.ts: with the labels in
 * it, fixing a typo would invalidate every recorded score.
 */
export async function computeScoringFingerprint(
  config: Pick<
    EventEvaluationConfigV2,
    (typeof SCORING_FINGERPRINT_FIELDS)[number]
  >
): Promise<string> {
  return sha256Hex(canonicalStringify(semanticProjection(config)));
}

export async function verifyConfigContentHash(
  config: EventEvaluationConfigV2
): Promise<boolean> {
  const recomputed = await computeConfigContentHash(config);
  return recomputed === config.contentHash;
}
