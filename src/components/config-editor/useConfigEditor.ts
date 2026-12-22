import { useEffect, useReducer, useState } from "react";
import { Timestamp } from "firebase/firestore";
import {
  emptyDraft,
  isSecureContextForHashing,
  stampDraft,
  type ConfigDraft,
} from "@/evaluation/configDraft";
import { canonicalStringify } from "@/evaluation/configHash";
import { validateEvaluationConfig } from "@/evaluation/configValidation";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";
import { editorReducer, type EditorAction } from "./editorReducer";

/**
 * The draft, and what it would be published as (hashes and validation errors).
 * That is derived after a pause in typing, so it lags the draft: publishing has
 * to wait while `isDeriving`.
 */

const DEBOUNCE_MS = 250;

/**
 * Firestore's limit for one document, which many categories and slots can
 * reach.
 */
const FIRESTORE_DOC_LIMIT_BYTES = 1_048_576;

export interface ConfigEditorState {
  draft: ConfigDraft;
  dispatch: (action: EditorAction) => void;
  /** The stamped config, or null while deriving or if stamping failed. */
  stamped: EventEvaluationConfigV2 | null;
  errors: string[];
  isDeriving: boolean;
  isDirty: boolean;
  canPublish: boolean;
  approximateBytes: number;
  byteLimit: number;
  secureContext: boolean;
  reset: (draft: ConfigDraft) => void;
}

interface Derivation {
  stamped: EventEvaluationConfigV2 | null;
  errors: string[];
}

const INSECURE_CONTEXT_ERRORS = [
  "This page is not running in a secure context, so configuration " +
    "hashes cannot be computed. Open the app over https or on localhost.",
];

async function derive(draft: ConfigDraft): Promise<Derivation> {
  try {
    // Not part of the hashes; publishing sets the real time.
    const stamped = await stampDraft(draft, Timestamp.fromMillis(0));
    const validation = validateEvaluationConfig(stamped);
    return { stamped, errors: validation.ok ? [] : validation.errors };
  } catch (error) {
    return { stamped: null, errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export function useConfigEditor(
  initialDraft?: ConfigDraft,
  initialConfigVersion = "config-v1"
): ConfigEditorState {
  const [draft, dispatch] = useReducer(
    editorReducer,
    undefined,
    () => initialDraft ?? emptyDraft(initialConfigVersion)
  );
  const [baseline, setBaseline] = useState(() => canonicalStringify(draft));
  // The last finished derivation, with the draft it belongs to: the current
  // one is still being derived whenever that is a different draft.
  const [derived, setDerived] = useState<(Derivation & { draft: ConfigDraft }) | null>(null);

  const secureContext = isSecureContextForHashing();
  const isDeriving = secureContext && derived?.draft !== draft;
  const stamped = derived?.stamped ?? null;
  const errors = secureContext ? (derived?.errors ?? []) : INSECURE_CONTEXT_ERRORS;

  const serialized = canonicalStringify(draft);
  const approximateBytes = new TextEncoder().encode(serialized).length;

  useEffect(() => {
    if (!secureContext) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void derive(draft).then((derivation) => {
        if (!cancelled) setDerived({ ...derivation, draft });
      });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, secureContext]);

  const reset = (next: ConfigDraft) => {
    setBaseline(canonicalStringify(next));
    dispatch({ type: "replaceDraft", draft: next });
  };

  return {
    draft,
    dispatch,
    stamped,
    errors,
    isDeriving,
    isDirty: serialized !== baseline,
    canPublish:
      secureContext &&
      !isDeriving &&
      stamped !== null &&
      errors.length === 0 &&
      approximateBytes < FIRESTORE_DOC_LIMIT_BYTES,
    approximateBytes,
    byteLimit: FIRESTORE_DOC_LIMIT_BYTES,
    secureContext,
    reset,
  };
}
