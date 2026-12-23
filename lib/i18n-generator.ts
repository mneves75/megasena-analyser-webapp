/** Text of the bet generator, kept apart because the browser loads it (`src/generator-island.tsx`). */
export const generatorText = {
  errorPrefix: 'Erro',
  errorFallback: 'Erro ao gerar apostas. Tente novamente.',
  budget: {
    title: 'Orçamento',
    customValue: 'Valor Personalizado',
    quickValues: 'Valores Rápidos',
    selectedBudget: 'Orçamento selecionado:',
    minValueLabel: 'Valor mínimo:',
    maxValueLabel: 'Valor máximo:',
    optimizedLimitHint:
      'No modo Otimizado o limite é de R$ 20.000. Para valores maiores, escolha outro modo de geração.',
    placeholder: '0,00',
    currencyPrefix: 'R$',
  },
  controls: {
    title: 'Configurações de Geração',
    strategyLabel: 'Estratégia de Números',
    modeLabel: 'Modo de Geração',
    generate: 'Gerar Apostas',
    generating: 'Gerando apostas...',
  },
  strategies: [
    {
      value: 'balanced',
      label: 'Balanceada',
      description: 'Mix de números quentes e frios',
    },
    {
      value: 'hot_numbers',
      label: 'Quentes',
      description: 'Mais sorteados',
    },
    {
      value: 'cold_numbers',
      label: 'Frios',
      description: 'Menos sorteados',
    },
    {
      value: 'random',
      label: 'Aleatória',
      description: 'Totalmente aleatório',
    },
    {
      value: 'fibonacci',
      label: 'Fibonacci',
      description: 'Sequência matemática',
    },
  ],
  modes: [
    {
      value: 'optimized',
      label: 'Otimizada',
      description: 'Minimiza desperdício do orçamento',
    },
    {
      value: 'simple_only',
      label: 'Apenas Simples',
      description: 'Somente apostas de 6 números',
    },
    {
      value: 'mixed',
      label: 'Mista',
      description: '60% múltiplas, 40% simples',
    },
    {
      value: 'multiple_only',
      label: 'Apenas Múltipla',
      description: 'Uma aposta múltipla (7-20 números)',
    },
  ],
  summary: {
    title: 'Resumo das Apostas',
    generatedSingle: 'aposta gerada',
    generatedPlural: 'apostas geradas',
    totalCost: 'Custo Total',
    utilization: 'Utilização',
    utilizationGreat: 'Ótimo',
    uniqueNumbers: 'Números Únicos',
    remaining: 'Restante',
    average: 'Média',
    simpleLabel: 'simples',
    multipleSingle: 'múltipla',
    multiplePlural: 'múltiplas',
    previous: 'Anterior',
    next: 'Próxima',
    pageInfoPrefix: 'Exibindo',
    pageInfoMiddle: 'a',
    pageInfoSuffix: 'de',
    betsLabel: 'apostas',
    remainingTipPrefix: 'Você ainda tem',
    remainingTipSuffix: 'disponível. Considere aumentar o orçamento para maximizar a utilização.',
  },
  betCard: {
    betLabel: 'Aposta',
    copy: 'Copiar',
    copied: 'Copiado',
    strategyLabel: 'Estratégia',
    strategyFallbackSuffix: '(complementada)',
    numbersLabel: 'números',
    typeSimple: 'Simples',
    typeMultiplePrefix: 'Múltipla',
  },
} as const;

export function formatStrategyLabel(strategy: string): string {
  const isMultiple = strategy.startsWith('multiple_');
  // A bet marked `_fallback` could not be filled from the chosen strategic pool
  // and was completed from all 60 numbers. Hiding that marker presented a random
  // set as if it honoured the selected strategy, so it is now shown.
  const isFallback = strategy.endsWith('_fallback');
  const sanitized = strategy
    .replace(/^multiple_/, '')
    .replace(/_fallback$/, '')
    .trim();

  const base =
    generatorText.strategies.find(({ value }) => value === sanitized)?.label ??
    sanitized.replace(/_/g, ' ');
  const label = isFallback ? `${base} ${generatorText.betCard.strategyFallbackSuffix}` : base;
  if (isMultiple) {
    return `${generatorText.betCard.typeMultiplePrefix} ${label}`;
  }
  return label;
}

export function formatBetTypeLabel(type: 'simple' | 'multiple', numberCount: number): string {
  if (type === 'simple') {
    return generatorText.betCard.typeSimple;
  }
  return `${generatorText.betCard.typeMultiplePrefix} (${numberCount} ${generatorText.betCard.numbersLabel})`;
}
