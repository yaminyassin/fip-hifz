export type CategorySelection = "all" | readonly string[];

export function toggleCategory(
  selection: CategorySelection,
  category: string,
  isSelected: boolean
): CategorySelection {
  const others = selection === "all" ? [] : selection.filter((id) => id !== category);
  if (isSelected) return [...others, category];
  return others.length === 0 ? "all" : others;
}
