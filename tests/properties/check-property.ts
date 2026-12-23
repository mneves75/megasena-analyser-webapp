export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

export function integer(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

export function pick<T>(random: () => number, values: readonly T[]): T {
  return values[integer(random, 0, values.length - 1)]!;
}

export function lotteryNumbers(random: () => number): number[] {
  const numbers = Array.from({ length: 60 }, (_, index) => index + 1);
  for (let i = 0; i < 6; i++) {
    const next = integer(random, i, 59);
    [numbers[i], numbers[next]] = [numbers[next]!, numbers[i]!];
  }
  return numbers.slice(0, 6);
}

export async function checkProperty<T>(options: {
  seed: number;
  cases?: number;
  generate: (random: () => number) => T;
  shrink: (value: T) => readonly T[];
  check: (value: T) => void | Promise<void>;
}): Promise<void> {
  const random = seededRandom(options.seed);
  for (let index = 0; index < (options.cases ?? 256); index++) {
    const sample = options.generate(random);
    try {
      await options.check(sample);
    } catch (error) {
      const visited = new Set([JSON.stringify(sample)]);
      let smallest = sample;
      let cause = error;
      for (let step = 0; step < 64; step++) {
        let shrunk = false;
        for (const candidate of options.shrink(smallest)) {
          const key = JSON.stringify(candidate);
          if (visited.has(key)) continue;
          visited.add(key);
          try {
            await options.check(candidate);
          } catch (failure) {
            smallest = candidate;
            cause = failure;
            shrunk = true;
            break;
          }
        }
        if (!shrunk) break;
      }
      const message = `Property failed at seed 0x${options.seed.toString(16)}, case ${index}
Input: ${JSON.stringify(sample)}
Shrunk: ${JSON.stringify(smallest)}`;
      // The cause is the shrunk input's failure, not the first one.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(message, { cause });
    }
  }
}
