import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { GenerationControls } from '@/components/bet-generator/generation-controls';
import { generatorText } from '@/lib/i18n-generator';

function renderControls(overrides: Partial<Parameters<typeof GenerationControls>[0]> = {}) {
  const onStrategyChange = vi.fn();
  const onModeChange = vi.fn();
  const onGenerate = vi.fn();
  const utils = render(
    <GenerationControls
      strategy="balanced"
      mode="optimized"
      onStrategyChange={onStrategyChange}
      onModeChange={onModeChange}
      onGenerate={onGenerate}
      {...overrides}
    />
  );
  return { ...utils, onStrategyChange, onModeChange, onGenerate };
}

describe('GenerationControls', () => {
  it('exposes both groups with their labels and one checked radio each', () => {
    renderControls();
    const strategyGroup = screen.getByRole('group', { name: generatorText.controls.strategyLabel });
    const modeGroup = screen.getByRole('group', { name: generatorText.controls.modeLabel });

    expect(within(strategyGroup).getAllByRole('radio')).toHaveLength(generatorText.strategies.length);
    expect(within(modeGroup).getAllByRole('radio')).toHaveLength(generatorText.modes.length);
    expect(within(strategyGroup).getAllByRole('radio', { checked: true })).toHaveLength(1);
    expect(within(modeGroup).getAllByRole('radio', { checked: true })).toHaveLength(1);
  });

  it('disables only the generate button when disabled, so the mode can still change', () => {
    const { onModeChange } = renderControls({ disabled: true });
    expect(screen.getByRole('button', { name: generatorText.controls.generate })).toBeDisabled();
    const modeGroup = screen.getByRole('group', { name: generatorText.controls.modeLabel });
    const other = within(modeGroup)
      .getAllByRole('radio', { checked: false })[0]!;
    fireEvent.click(other);
    expect(onModeChange).toHaveBeenCalledTimes(1);
  });

  it('marks the button busy while generating', () => {
    renderControls({ isGenerating: true });
    const button = screen.getByRole('button', { busy: true });
    expect(button).toHaveTextContent(generatorText.controls.generating);
    expect(button).toBeDisabled();
  });
});
