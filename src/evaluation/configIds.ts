import type { ConfigDraft } from "./configDraft";
import type {
  EvaluationInputDefinition,
  EventCategoryDefinition,
  ParticipantAdjustmentDefinition,
  QuestionOverrideRule,
  QuestionTypeDefinition,
} from "./types";

/**
 * Gives generated ids like CAT_14 or input_12 a readable form, taken from the
 * label, when a config is published. They end up in every score, in exports and
 * in Firestore.
 *
 * An id that was published before never changes: scores refer to it, and the
 * assignment hash covers it.
 */

/** Ids this module minted; anything else was chosen deliberately. */
const GENERATED_ID = /^(CAT|qt|adj|input|rule)_\d+$/;

/** Like the existing ids, e.g. `judge_correction`. */
export function slugifyConfigId(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/** Allocates `base`, or `base_2`, `base_3`… if it is taken. */
function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base}_${suffix}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  throw new Error(`unable to allocate a unique config id for "${base}"`);
}

/** The id stays when it was published or chosen by hand. */
function resolveId(
  currentId: string,
  label: string,
  publishedIds: ReadonlySet<string>,
  taken: Set<string>
): string {
  if (publishedIds.has(currentId) || !GENERATED_ID.test(currentId)) {
    taken.add(currentId);
    return currentId;
  }
  const slug = slugifyConfigId(label);
  if (slug === "") {
    // The label is only punctuation or emoji. The generated id is better than
    // an empty one, which is invalid.
    taken.add(currentId);
    return currentId;
  }
  return uniqueId(slug, taken);
}

function remapInputs(
  inputs: readonly EvaluationInputDefinition[],
  publishedIds: ReadonlySet<string>
): { inputs: EvaluationInputDefinition[]; map: Map<string, string> } {
  const taken = new Set<string>();
  const map = new Map<string, string>();
  const next = inputs.map((input) => {
    const id = resolveId(input.id, input.label.default, publishedIds, taken);
    map.set(input.id, id);
    return { ...input, id } as EvaluationInputDefinition;
  });
  return { inputs: next, map };
}

export interface IdNormalizationResult {
  draft: ConfigDraft;
  /** old id -> new id, for anything that moved. Empty when nothing changed. */
  renamed: Map<string, string>;
}

/**
 * @param publishedIds the ids of the published config; empty for a new event.
 */
export function normalizeGeneratedIds(
  draft: ConfigDraft,
  publishedIds: ReadonlySet<string> = new Set()
): IdNormalizationResult {
  const renamed = new Map<string, string>();

  const questionTypeIds = new Set<string>();
  // old questionTypeId -> (old inputId -> new inputId)
  const inputMaps = new Map<string, Map<string, string>>();
  const questionTypes: Record<string, QuestionTypeDefinition> = {};

  for (const questionType of Object.values(draft.questionTypes).sort(
    (a, b) => a.order - b.order
  )) {
    const id = resolveId(
      questionType.id,
      questionType.label.default,
      publishedIds,
      questionTypeIds
    );
    if (id !== questionType.id) renamed.set(questionType.id, id);

    const { inputs, map } = remapInputs(questionType.inputs, publishedIds);
    for (const [oldId, newId] of map) {
      if (oldId !== newId) renamed.set(oldId, newId);
    }
    inputMaps.set(questionType.id, map);

    questionTypes[id] = { ...questionType, id, inputs } as QuestionTypeDefinition;
  }

  // Old questionTypeId -> new, so rules can be rewritten.
  const questionTypeRename = new Map<string, string>();
  for (const questionType of Object.values(draft.questionTypes)) {
    const moved = renamed.get(questionType.id);
    questionTypeRename.set(questionType.id, moved ?? questionType.id);
  }

  const categoryIds = new Set<string>();
  const categories: Record<string, EventCategoryDefinition> = {};
  for (const category of Object.values(draft.categories).sort(
    (a, b) => a.order - b.order
  )) {
    const id = resolveId(
      category.id,
      category.label.default,
      publishedIds,
      categoryIds
    );
    if (id !== category.id) renamed.set(category.id, id);
    categories[id] = { ...category, id };
  }

  const adjustmentIds = new Set<string>();
  const participantAdjustments: Record<string, ParticipantAdjustmentDefinition> = {};
  for (const adjustment of Object.values(draft.participantAdjustments).sort(
    (a, b) => a.order - b.order
  )) {
    const id = resolveId(
      adjustment.id,
      adjustment.label.default,
      publishedIds,
      adjustmentIds
    );
    if (id !== adjustment.id) renamed.set(adjustment.id, id);
    const { inputs, map } = remapInputs(adjustment.inputs, publishedIds);
    for (const [oldId, newId] of map) {
      if (oldId !== newId) renamed.set(oldId, newId);
    }
    participantAdjustments[id] = {
      ...adjustment,
      id,
      inputs,
    } as ParticipantAdjustmentDefinition;
  }

  // The rules refer to the ids above. Unchanged they would be valid, but never
  // fire.
  const ruleIds = new Set<string>();
  const overrideRules: QuestionOverrideRule[] = draft.overrideRules.map((rule) => {
    const conditions = rule.when.conditions.map((condition) => {
      const oldQuestionTypeId = condition.input.questionTypeId;
      const questionTypeId =
        questionTypeRename.get(oldQuestionTypeId) ?? oldQuestionTypeId;
      const inputId =
        inputMaps.get(oldQuestionTypeId)?.get(condition.input.inputId) ??
        condition.input.inputId;
      return { ...condition, input: { questionTypeId, inputId } };
    });

    let action = rule.action;
    if (action.kind === "setSectionImpact") {
      action = {
        ...action,
        questionTypeId:
          questionTypeRename.get(action.questionTypeId) ?? action.questionTypeId,
      };
    }

    // Nothing refers to a rule's id, but validation messages show it.
    const id = resolveId(
      rule.id,
      `${conditions[0]?.input.inputId ?? "rule"}_${action.kind}`,
      publishedIds,
      ruleIds
    );
    if (id !== rule.id) renamed.set(rule.id, id);

    return { ...rule, id, when: { ...rule.when, conditions }, action };
  });

  return {
    draft: {
      ...draft,
      categories,
      questionTypes,
      participantAdjustments,
      overrideRules,
    },
    renamed,
  };
}

export function collectConfigIds(
  config: Pick<
    ConfigDraft,
    "categories" | "questionTypes" | "participantAdjustments" | "overrideRules"
  >
): Set<string> {
  const ids = new Set<string>();
  for (const category of Object.values(config.categories)) ids.add(category.id);
  for (const questionType of Object.values(config.questionTypes)) {
    ids.add(questionType.id);
    for (const input of questionType.inputs) ids.add(input.id);
  }
  for (const adjustment of Object.values(config.participantAdjustments)) {
    ids.add(adjustment.id);
    for (const input of adjustment.inputs) ids.add(input.id);
  }
  for (const rule of config.overrideRules) ids.add(rule.id);
  return ids;
}
