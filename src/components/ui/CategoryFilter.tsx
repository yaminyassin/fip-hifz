import { Filter } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shadcn/dropdown-menu";
import { toggleCategory, type CategorySelection } from "@/lib/categoryFilter";

interface CategoryFilterProps {
  categories: readonly string[];
  selection: CategorySelection;
  onChange: (selection: CategorySelection) => void;
}

export function CategoryFilter({ categories, selection, onChange }: CategoryFilterProps) {
  const { t } = useTranslation();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="flex items-center gap-2">
          <Filter className="h-4 w-4" />
          <span>{t("participants.filter.by_category")}</span>
          {selection !== "all" && selection.length > 0 && (
            <>
              <div className="mx-2 h-4 w-px bg-muted-foreground/30" />
              <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                {selection.length}
              </span>
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuLabel>{t("participants.filter.select_categories")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={selection === "all"}
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) => onChange(checked ? "all" : [])}
        >
          {t("participants.filter.all_categories")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {categories.map((category) => (
          <DropdownMenuCheckboxItem
            key={category}
            checked={selection !== "all" && selection.includes(category)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => onChange(toggleCategory(selection, category, checked))}
          >
            {category}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
