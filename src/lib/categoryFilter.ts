/** What is selected in a category filter: every category, or these ones. */
export type CategorySelection = "all" | readonly string[];

/** The selection after ticking or unticking one category. Unticking the last one
 * goes back to every category. */
export function toggleCategory(
  selection: CategorySelection,
  category: string,
  isSelected: boolean
): CategorySelection {
  const others = selection === "all" ? [] : selection.filter((id) => id !== category);
  if (isSelected) return [...others, category];
  return others.length === 0 ? "all" : others;
}
