import { Button } from '@/components/ui/button';
import { type BetGenerationMode } from '@/lib/constants';
import { type BetStrategy } from '@/lib/analytics/bet-generator.types';
import { cn } from '@/lib/utils';
import { generatorText } from '@/lib/i18n-generator';

interface GenerationControlsProps {
  strategy: BetStrategy;
  mode: BetGenerationMode;
  onStrategyChange: (strategy: BetStrategy) => void;
  onModeChange: (mode: BetGenerationMode) => void;
  onGenerate: () => void;
  isGenerating?: boolean;
  /**
   * Blocks generation only. The strategy and mode options stay interactive:
   * the budget ceiling depends on the selected mode, so disabling the mode
   * selector alongside the button would strand the user on an over-budget
   * message that tells them to pick a different mode.
   */
  disabled?: boolean;
  className?: string;
}

/** One choice of several. Native radios bring the arrow keys and the single tab stop. */
function Options<T extends string>({ name, label, options, value, onChange }: {
  name: string;
  label: string;
  options: readonly { value: T; label: string; description: string }[];
  value: T;
  onChange: (value: T) => void;
}): React.JSX.Element {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold text-foreground">{label}</legend>
      <div className="border-t-2 border-primary">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 border-b border-border py-3 transition-colors hover:bg-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              aria-describedby={`${name}-${option.value}`}
              aria-label={option.label}
              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-primary outline-none checked:border-[6px]"
            />
            <span className="min-w-0">
              <span className="block font-medium text-foreground">{option.label}</span>
              <span id={`${name}-${option.value}`} className="block text-sm text-muted-foreground">
                {option.description}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function GenerationControls({
  strategy,
  mode,
  onStrategyChange,
  onModeChange,
  onGenerate,
  isGenerating = false,
  disabled = false,
  className,
}: GenerationControlsProps) {
  return (
    <div className={cn('space-y-6', className)}>
      <h3 className="text-lg font-semibold leading-tight">{generatorText.controls.title}</h3>
      <div className="grid gap-8 md:grid-cols-2">
        <Options
          name="strategy"
          label={generatorText.controls.strategyLabel}
          options={generatorText.strategies}
          value={strategy}
          onChange={onStrategyChange}
        />
        <Options
          name="mode"
          label={generatorText.controls.modeLabel}
          options={generatorText.modes}
          value={mode}
          onChange={onModeChange}
        />
      </div>

      <Button
        onClick={onGenerate}
        disabled={disabled || isGenerating}
        aria-busy={isGenerating}
        size="lg"
        className="h-12 w-full sm:w-auto sm:min-w-64"
      >
        {isGenerating ? generatorText.controls.generating : generatorText.controls.generate}
      </Button>
    </div>
  );
}
