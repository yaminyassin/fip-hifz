import { canonicalStringify, sha256Hex } from "./configHash";

/**
 * A hash, because joined ids can collide ("a_b" + "c" and "a" + "b_c") and can
 * be too long for Firestore.
 */
export function evaluationScoreDocId(
  participantId: string,
  juryId: string,
  questionNumber: number
): Promise<string> {
  return sha256Hex(canonicalStringify({ participantId, juryId, questionNumber }));
}

export function juryEvaluationInputsDocId(
  participantId: string,
  juryId: string
): Promise<string> {
  return sha256Hex(canonicalStringify({ participantId, juryId }));
}
