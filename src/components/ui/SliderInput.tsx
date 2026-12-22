import { Card } from "@/components/shadcn/card";
import { Slider } from "@/components/shadcn/slider";

export interface SliderInputProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number;
}

export const SliderInput = ({
  label,
  value,
  onChange,
  disabled = false,
  min = 0,
  max = 5,
  step = 1,
}: SliderInputProps) => {
  const handleValueChange = (newValue: number[]) => {
    onChange(newValue[0]);
  };

  return (
    <Card
      className={`w-full min-w-0 p-3 ${disabled ? "opacity-60" : ""}`}
      data-testid={`slider-input-${label}`}
    >
      <div className="flex h-full min-h-9 min-w-0 flex-col justify-center gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 text-xs font-medium leading-tight text-muted-foreground">
            {label}
          </span>
          <span className="text-sm font-bold text-primary">{value}</span>
        </div>
        <Slider
          value={[value]}
          onValueChange={handleValueChange}
          max={max}
          min={min}
          step={step}
          disabled={disabled}
          className="w-full py-1"
          aria-label={label}
        />
      </div>
    </Card>
  );
};
