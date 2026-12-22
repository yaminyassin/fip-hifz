import type { Timestamp } from "firebase/firestore";
import { computeConfigContentHash, computeScoringFingerprint } from "./configHash";
import type { EventEvaluationConfigV2 } from "./types";

/**
 * A config without the fields that `stampDraft` derives when it is published,
 * so the editor cannot publish hashes that do not match the content.
 */
export type ConfigDraft = Omit<
  EventEvaluationConfigV2,
  "contentHash" | "scoringFingerprint" | "provisionedAt"
>;

/**
 * `scoringFingerprint` is one of the fields in `contentHash`, so it comes
 * first.
 */
export async function stampDraft(
  draft: ConfigDraft,
  provisionedAt: Timestamp
): Promise<EventEvaluationConfigV2> {
  const scoringFingerprint = await computeScoringFingerprint(draft);
  const withoutHash = { ...draft, scoringFingerprint };
  const contentHash = await computeConfigContentHash(withoutHash);
  return { ...withoutHash, contentHash, provisionedAt };
}

export function draftFromConfig(config: EventEvaluationConfigV2): ConfigDraft {
  const {
    contentHash: _contentHash,
    scoringFingerprint: _scoringFingerprint,
    provisionedAt: _provisionedAt,
    ...draft
  } = config;
  void _contentHash;
  void _scoringFingerprint;
  void _provisionedAt;
  return draft;
}

/**
 * Has no categories and no question types, so it cannot be published before the
 * organizer has defined them.
 */
export function emptyDraft(configVersion: string): ConfigDraft {
  return {
    schemaVersion: 2,
    configVersion,
    algorithmVersion: "jury-first-v2",
    scoring: {
      baseScorePerQuestion: 100,
      questionBounds: { min: 0, max: 105 },
      finalBounds: { min: 0, max: 110 },
      rounding: "ecmascript-math-round",
      outputDecimals: 2,
      missingQuestionPolicy: "incompleteEvaluation",
    },
    categories: {},
    questionTypes: {},
    overrideRules: [],
    participantAdjustments: {},
  };
}

/**
 * `crypto.subtle` is missing outside a secure context, for example when a
 * laptop serves the app over plain http on a venue's network. Publishing and
 * saving marks need it, so check before offering the editor. localhost and
 * https are fine.
 */
export function isSecureContextForHashing(): boolean {
  return (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.subtle !== "undefined"
  );
}
