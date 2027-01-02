/** The shipped draws, and what the pages say about any archive, against counts a person could make by hand. */
import { expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { renderToString } from 'hono/jsx/dom/server';
import lines from '../data/draws.txt';
import { drawPage, draws, megaDaViradaEdition, numberPage, years, type Archive, type Draw } from '../src/archive';
import { isDay, NUMBERS, senaResult } from '../src/format';
import type { Page } from '../src/page';
import { contestPage } from '../src/pages/contest';
import { homePage } from '../src/pages/home';
import { numberPage as numberHtml } from '../src/pages/number';
import { statisticsPage } from '../src/pages/statistics';
import { viradaPage } from '../src/pages/virada';
import { yearPage } from '../src/pages/year';
import { decades, delays, pairs, PRIMES, prizes, streaks, sumStats, trends } from '../src/stats';
import { sitemapXml } from '../src/text';
import { archives } from './arbitrary';

const count = <T>(items: readonly T[], matches: (item: T) => boolean) => items.filter(matches).length;
const has = (number: number) => (draw: Draw) => draw.numbers.includes(number);
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
/** The shipped archive as it was on some day. */
const past = fc.integer({ min: 500, max: draws.length }).map((length) => draws.slice(0, length));

test('the shipped archive has every contest once, in order and complete', () => {
  expect(lines).toEndWith('}\n');
  draws.forEach((draw, position) => {
    const { sena, quina, quadra, numbers } = draw;
    const sound = Object.keys(draw).join() === Object.keys(draws[0]!).join()
      && draw.contestNumber === position + 1
      && isDay(draw.drawDate) && draw.drawDate > (draws[position - 1]?.drawDate ?? '')
      && numbers.length === 6 && numbers.every((number, index) => number > (numbers[index - 1] ?? 0) && number <= 60)
      && [sena, quina, quadra].every(({ winners, prize }) => Number.isInteger(winners) && winners >= 0 && prize >= 0 && (winners > 0) === (prize > 0))
      && quadra.winners > 0 && draw.accumulated === (sena.winners === 0)
      && (megaDaViradaEdition(draw) === null || !draw.accumulated)
      && [draw.accumulatedValue, draw.nextEstimatedPrize, draw.totalCollection].every((amount) => amount === null || amount > 0);
    if (!sound) throw new Error(`Contest ${position + 1} is wrong: ${JSON.stringify(draw)}`);
  });
});

test('each number is counted as a person would count it', async () => {
  await fc.assert(fc.property(archives, fc.constantFrom(...NUMBERS), (archive, number) => {
    const history = archive.map((draw) => (has(number)(draw) ? 'x' : '-')).join('');
    const together = NUMBERS.filter((other) => other !== number)
      .map((other) => ({ number: other, count: count(archive, (draw) => has(number)(draw) && has(other)(draw)) }));
    const page = numberPage(archive, number)!;

    expect(page.frequency).toBe(count(archive, has(number)));
    expect(page.rank).toBe(1 + count(NUMBERS, (other) => count(archive, has(other)) > page.frequency));
    expect(page.lastAppearance.drawsSince).toBe(history.length - 1 - history.lastIndexOf('x'));
    expect(page.longestGap).toBe(Math.max(...history.split('x').map((wait) => wait.length)));
    expect(page.averageInterval).toBeCloseTo((history.lastIndexOf('x') - history.indexOf('x')) / (page.frequency - 1), 9);
    expect(page.companions).toEqual(together.filter((other) => other.count > 0).toSorted((a, b) => b.count - a.count).slice(0, 6));
  }), { numRuns: 50 });
});

test('the wait of a number is compared with its usual one', async () => {
  await fc.assert(fc.property(past, (archive) => {
    for (const { number, delayDraws, delayCategory } of delays(archive)) {
      expect(delayDraws).toBe(archive.length - 1 - archive.findLastIndex(has(number)));
      const usual = archive.length / count(archive, has(number));
      expect(delayCategory).toBe(delayDraws <= 5 ? 'recent' : (['normal', 'overdue', 'critical'] as const)[count([1, 1.5], (limit) => delayDraws > usual * limit)]!);
    }
  }), { numRuns: 20 });
});

test('pairs are compared with chance', async () => {
  await fc.assert(fc.property(past, (archive) => {
    for (const { pair: [low, high], frequency, expectedFrequency } of pairs(archive).slice(0, 5)) {
      expect(frequency).toBe(count(archive, (draw) => has(low)(draw) && has(high)(draw)));
      // Of the 60 × 59 ordered pairs a draw has 6 × 5, here tilted by how often each number came up.
      const uniform = archive.length * ((6 * 5) / (60 * 59));
      const tilt = (count(archive, has(low)) * count(archive, has(high))) / (archive.length / 10) ** 2;
      expect(expectedFrequency).toBeCloseTo(uniform * tilt, 1);
    }
  }), { numRuns: 5 });
  // Half-way correlation (3.835 -> 3.84) must keep exact operation order without ULP drift.
  expect(pairs(draws.slice(0, 104)).find(({ pair: [a, b] }) => a === 10 && b === 60)?.correlation).toBe(3.84);
  expect(years([])).toEqual([]);
  expect(trends([], [1], 'yearly')).toEqual([]);
});

const round2 = (value: number) => Math.round(value * 100) / 100;
const paidAvg = (rows: readonly Draw[], tier: 'sena' | 'quina') => {
  const won = rows.filter((draw) => draw[tier].winners > 0);
  return won.length === 0 ? 0 : won.reduce((acc, draw) => acc + Math.round(draw[tier].prize * 100), 0) / won.length / 100;
};

test('lists are in the order they claim and leave nobody out, and figures agree with the ones beside them', async () => {
  await fc.assert(fc.property(past, (archive) => {
    const { luckyNumbers, unluckyNumbers } = prizes(archive);
    const averages = [luckyNumbers.toReversed(), unluckyNumbers].map((rows) => rows.map(({ averagePrizeSena }) => averagePrizeSena));
    expect(averages).toEqual(averages.map((values) => values.toSorted((a, b) => a - b)));

    const cold = new Set(streaks(archive).coldNumbers.map(({ number }) => number));
    expect(NUMBERS.filter((number) => !archive.slice(-10).some(has(number)) && !cold.has(number))).toEqual([]);
    for (const { percentage, expectedPercentage, deviation } of decades(archive)) expect(deviation).toBeCloseTo(percentage - expectedPercentage, 9);
    // A sum is a whole number, and so is the one that separates some of them from the others.
    expect(Object.values(sumStats(archive).percentiles).filter((value) => !Number.isInteger(value))).toEqual([]);
    // Mode ties follow first-seen archive order, matching the Map-based reference.
    const sumCounts = new Map<number, number>();
    for (const draw of archive) {
      const value = sum(draw.numbers);
      sumCounts.set(value, (sumCounts.get(value) ?? 0) + 1);
    }
    const expectedMode = [...sumCounts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];
    expect(sumStats(archive).mode).toBe(expectedMode);
    // Single-pass typed-array prize averages match a straightforward per-number pass.
    const overallSena = paidAvg(archive, 'sena');
    const refPrizes = NUMBERS.map((number) => {
      const withNumber = archive.filter(has(number));
      const sena = paidAvg(withNumber, 'sena');
      return { number, averagePrizeSena: round2(sena), correlationScore: round2(sena / overallSena) };
    }).toSorted((a, b) => b.averagePrizeSena - a.averagePrizeSena);
    expect(luckyNumbers.map(({ number, averagePrizeSena }) => [number, averagePrizeSena]))
      .toEqual(refPrizes.filter(({ correlationScore }) => correlationScore > 1).slice(0, 15).map(({ number, averagePrizeSena }) => [number, averagePrizeSena]));
    expect(unluckyNumbers.map(({ number, averagePrizeSena }) => [number, averagePrizeSena]))
      .toEqual(refPrizes.filter(({ correlationScore }) => correlationScore < 1).slice(-15).toReversed().map(({ number, averagePrizeSena }) => [number, averagePrizeSena]));
  }), { numRuns: 20, examples: [[draws], [draws.slice(0, 606)]] });
});

const bucketOf = (drawDate: string, period: 'yearly' | 'quarterly' | 'monthly') => (
  period === 'yearly' ? drawDate.slice(0, 4)
    : period === 'monthly' ? drawDate.slice(0, 7)
      : `${drawDate.slice(0, 4)}-Q${Math.ceil(Number(drawDate.slice(5, 7)) / 3)}`
);

test('trends counts match per-period filtering across yearly, quarterly, and monthly buckets', async () => {
  await fc.assert(fc.property(
    archives,
    fc.uniqueArray(fc.constantFrom(...NUMBERS), { minLength: 1, maxLength: 6 }),
    fc.constantFrom<'yearly' | 'quarterly' | 'monthly'>('yearly', 'quarterly', 'monthly'),
    (archive, chosen, period) => {
      const ref = [...Map.groupBy(archive, (draw) => bucketOf(draw.drawDate, period))].map(([name, rows]) => ({
        period: name,
        ...Object.fromEntries(chosen.map((number) => [`num_${number}`, rows.filter(has(number)).length])),
      }));
      expect(trends(archive, chosen, period)).toEqual(ref);
    },
  ), { numRuns: 30 });
});

const text = ({ title, description, content }: Page) => `${title}\n${description}\n${renderToString(content)}`;

test('the first page says how many bets share a prize, and a year with one draw has no range', async () => {
  await fc.assert(fc.property(archives, (archive) => {
    expect(text(homePage(archive))).toContain(senaResult(archive.at(-1)!));
    for (const { year, drawCount, lastContest } of years(archive)) {
      const html = text(yearPage(archive, year)!);
      expect(html).not.toMatch(/\b0\s+acumularam\b/i);
      if (drawCount === 1) expect(html).not.toMatch(new RegExp(`ao\\s+${lastContest}\\b|único concurso|maior prêmio|dezenas que mais saíram no ano`, 'i'));
    }
  }), { numRuns: 50, examples: [[draws]] });
});

test('a contest is described by its own numbers and by what came before it', async () => {
  await fc.assert(fc.property(archives, fc.nat(), (archive, seed) => {
    const position = seed % archive.length;
    const { numbers } = archive[position]!;
    const before = archive.slice(0, position);
    const { numberHistory, sumContext } = drawPage(archive, position + 1)!;

    expect(sumContext).toEqual({ earlierDraws: position, lowerSum: count(before, (draw) => sum(draw.numbers) < sum(numbers)) });
    for (const { number, timesDrawn, previous } of numberHistory) {
      const last = before.findLastIndex(has(number));
      expect(timesDrawn).toBe(1 + count(before, has(number)));
      expect(previous?.contestNumber).toBe(last === -1 ? undefined : last + 1);
      expect(previous?.drawsBetween).toBe(last === -1 ? undefined : position - last - 1);
    }
    // Once the next contest is known, the page never changes again.
    expect(text(contestPage(archive, position + 1)!)).toBe(text(contestPage(archive.slice(0, position + 2), position + 1)!));
  }), { numRuns: 30 });
});

test('the statistics page gives each share as it is, rounded once', async () => {
  await fc.assert(fc.property(past, (archive) => {
    const charts = [...text(statisticsPage(archive)).matchAll(/<ol class="c7">(.+?)<\/ol>/g)]
      .map(([, bars]) => [...bars!.matchAll(/<small>(.+?)<\/small>/g)].map(([, share]) => share));
    expect(charts).toEqual([(number: number) => number % 2 === 0, (number: number) => PRIMES.includes(number)].map((matches) => (
      Array.from({ length: 7 }, (_, wanted) => {
        const found = count(archive, ({ numbers }) => count(numbers, matches) === wanted);
        const tenths = Math.floor((2000 * found + archive.length) / (2 * archive.length));
        return found > 0 && tenths === 0 ? '&lt; 0,1%' : `${Math.floor(tenths / 10)},${tenths % 10}%`;
      })
    )));
  // Of the first 2000 draws, 24.15% and 17.65% lie exactly between two figures.
  }), { numRuns: 30, examples: [[draws.slice(0, 2000)]] });
});

/** Every page that has a date of its own in the sitemap. */
function datedPages(archive: Archive) {
  const virada = viradaPage(archive);
  return new Map([
    ...archive.map(({ contestNumber }): [string, string] => [`/concurso/${contestNumber}`, text(contestPage(archive, contestNumber)!)]),
    ...years(archive).map(({ year }): [string, string] => [`/resultados/${year}`, text(yearPage(archive, year)!)]),
    ...(virada ? [['/mega-da-virada', text(virada)] as const] : []),
  ]);
}

const lastModified = (archive: Archive) => new Map([...sitemapXml(archive).matchAll(/<loc>https:\/\/[^/]+(.+?)<\/loc><lastmod>(.+?)<\/lastmod>/g)]
  .map(([, path, day]): [string, string] => [path!, day!]));

test('a page that a new draw changes says so in the sitemap, and none shows a missing value', async () => {
  await fc.assert(fc.property(fc.limitShrink(archives, 20), (archive) => {
    const earlier = archive.slice(0, -1);
    const [before, after] = [datedPages(earlier), datedPages(archive)];
    const [then, now] = [lastModified(earlier), lastModified(archive)];
    const silent = [...after].filter(([path, html]) => before.has(path) && before.get(path) !== html && then.get(path) === now.get(path));
    expect(silent.map(([path]) => path)).toEqual([]);
    const everything = [...after.values(), text(numberHtml(archive, 1 + (archive.length % 60))!)].join('\n');
    // A share rounded to nothing or to all of them says something else.
    expect(/.{0,80}(?:NaN|undefined|null|Infinity|Invalid|\[object|R\$\s0,00|(?<![\d,])(?:0|100)%).{0,20}/.exec(everything)?.[0]).toBeUndefined();
  }), { numRuns: 8 });
});
