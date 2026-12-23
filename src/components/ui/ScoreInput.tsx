import { Button } from "@/components/shadcn/button";
import { Card } from "@/components/shadcn/card";
import { useTranslation } from "react-i18next";
import type { InputControl } from "@/evaluation/types";

type CounterControl = Extract<
  InputControl,
  "integerCounter" | "decimalCounter" | "incrementButton"
>;

export interface ScoreInputProps {
  control: CounterControl;
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number;
}

/** 0.1 + 0.2 is 0.30000000000000004: that is what the juror would read, and a
 * rule for exactly 0.3 would not match it. */
const withoutBinaryNoise = (value: number) => Number(value.toPrecision(12));

export const ScoreInput = ({
  control,
  label,
  value,
  onChange,
  disabled = false,
  min = 0,
  max = 10,
  step = 1,
}: ScoreInputProps) => {
  const { t } = useTranslation();

  const handleIncrement = () => {
    if (value < max) onChange(Math.min(max, withoutBinaryNoise(value + step)));
  };

  const handleDecrement = () => {
    if (value > min) onChange(Math.max(min, withoutBinaryNoise(value - step)));
  };

  return (
    <Card
      className={`w-full min-w-0 p-3 ${disabled ? "opacity-60" : ""}`}
      data-testid={`score-input-${label}`}
    >
      <div className="flex h-full min-h-9 min-w-0 flex-wrap content-center items-center justify-end gap-x-3 gap-y-2">
        <span className="min-w-20 flex-1 text-xs font-medium leading-tight text-muted-foreground">
          {label}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {control !== "incrementButton" ? (
            <Button
              size="icon"
              className="h-9 w-9"
              onClick={handleDecrement}
              disabled={value <= min || disabled}
              aria-label={`${label} ${t("jury.actions.decrease")}`}
            >
              -
            </Button>
          ) : null}

          <div className="flex h-9 w-9 items-center justify-center rounded-sm border border-gray-700 bg-background text-center">
            <span className="text-sm font-medium leading-none">{value}</span>
          </div>

          <Button
            size="icon"
            className="h-9 w-9"
            onClick={handleIncrement}
            disabled={value >= max || disabled}
            aria-label={`${label} ${t("jury.actions.increase")}`}
          >
            +
          </Button>
        </div>
      </div>
    </Card>
  );
};
