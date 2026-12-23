import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { BET_GENERATION_LIMITS, BUDGET_PRESETS } from '@/lib/constants';
import { parseBrl } from '@/lib/format';
import { cn, formatCurrency } from '@/lib/utils';
import { generatorText } from '@/lib/i18n-generator';

interface BudgetSelectorProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Adds the optimizer-specific hint when the value exceeds that mode's cap. */
  isOptimizedMode?: boolean;
  className?: string;
}

export function BudgetSelector({
  value,
  onChange,
  min = BET_GENERATION_LIMITS.MIN_BUDGET,
  max = BET_GENERATION_LIMITS.MAX_BUDGET,
  isOptimizedMode = false,
  className,
}: BudgetSelectorProps) {
  const [inputValue, setInputValue] = useState(() => value.toString().replace('.', ','));
  const numericInputValue = parseBrl(inputValue);
  // An empty or unparseable field reads as 0, so it shows the minimum message:
  // the generate button is disabled for the same reason, and the user sees it.
  const isBelowMin = numericInputValue < min;
  const isAboveMax = numericInputValue > max;
  const hasBudgetError = isBelowMin || isAboveMax;
  const errorId = 'budget-input-error';

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    onChange(parseBrl(val));
  };

  const handlePresetClick = (preset: number) => {
    setInputValue(preset.toString());
    onChange(preset);
  };

  return (
    <div className={cn('space-y-6', className)}>
      <h3 className="text-lg font-semibold leading-tight">{generatorText.budget.title}</h3>
      {/* Custom Input */}
      <div className="space-y-2">
        <label htmlFor="budget-input" className="block text-sm font-medium">
          {generatorText.budget.customValue}
        </label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            {generatorText.budget.currencyPrefix}
          </span>
          <input
            id="budget-input"
            type="text"
            value={inputValue}
            onChange={handleInputChange}
            inputMode="decimal"
            aria-invalid={hasBudgetError ? 'true' : undefined}
            aria-errormessage={hasBudgetError ? errorId : undefined}
            className="focus-ring flex h-11 w-full rounded-sm border border-input bg-card py-2 pl-10 pr-3 text-lg font-semibold tabular-nums transition-smooth placeholder:text-muted-foreground"
            placeholder={generatorText.budget.placeholder}
          />
        </div>
        {/* One line that is always there: the error takes the place of the range, so
            nothing below moves while the visitor types. */}
        <p
          id={errorId}
          className={cn('text-sm', hasBudgetError ? 'text-destructive' : 'text-muted-foreground')}
        >
          {isAboveMax
            ? `${generatorText.budget.maxValueLabel} ${formatCurrency(max)}${isOptimizedMode ? ` ${generatorText.budget.optimizedLimitHint}` : ''}`
            : isBelowMin
              ? `${generatorText.budget.minValueLabel} ${formatCurrency(min)}`
              : `De ${formatCurrency(min)} a ${formatCurrency(max)}`}
        </p>
      </div>

      {/* Presets */}
      <div className="space-y-2">
        <p id="budget-presets-label" className="text-sm font-medium leading-none">
          {generatorText.budget.quickValues}
        </p>
        <div role="group" aria-labelledby="budget-presets-label" className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {BUDGET_PRESETS.map((preset) => (
            <Button
              key={preset}
              variant={value === preset ? 'default' : 'outline'}
              size="tight"
              onClick={() => handlePresetClick(preset)}
              aria-pressed={value === preset}
            >
              R$ {preset}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
