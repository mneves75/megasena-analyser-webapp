import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DelayAnalysisEngine } from '@/lib/analytics/delay-analysis';
import { PairAnalysisEngine } from '@/lib/analytics/pair-analysis';
import { StatisticsEngine } from '@/lib/analytics/statistics';
import { StreakAnalysisEngine } from '@/lib/analytics/streak-analysis';
import { CaixaAPIClient } from '@/lib/api/caixa-client';
import { getDatabase, runMigrations } from '@/lib/db';
import { withDatabaseTransaction } from '@/lib/db-transaction';
import { appendDraws, type Draw } from '@/lib/draw-ingestion';
import { formatBrl, formatDrawDatePtBr, parseBrl, toIsoDate } from '@/lib/format';
import { checkProperty, integer, lotteryNumbers, pick } from './check-property';

/*
 * Each property states the rule that a bug fixed in the past had broken, so any
 * other way of breaking it fails too.
 */
beforeAll(() => runMigrations());
afterEach(() => vi.unstubAllGlobals());

const day = (offset: number): string => new Date(Date.UTC(2000, 0, 1 + offset)).toISOString().slice(0, 10);
const toDraw = (numbers: number[], index: number): Draw => ({
  contest: index + 1, date: day(index), numbers: [...numbers].sort((a, b) => a - b),
  prizeSena: null, winnersSena: 0, prizeQuina: null, winnersQuina: 0, prizeQuadra: null, winnersQuadra: 0,
  totalCollection: null, accumulated: false, accumulatedValue: null, nextEstimatedPrize: null, specialDraw: false,
});

// d83cd36, 46636cf, e8f3630, 6490492: pairs, delays and streaks each miscounted once.
it('every statistic equals a direct count over the draws', () =>
  checkProperty({
    seed: 0x5a75,
    generate: (random) => Array.from({ length: integer(random, 1, 14) }, () => lotteryNumbers(random)),
    shrink: (draws) => [draws.slice(1), draws.slice(0, -1)].filter((list) => list.length > 0),
    check: (draws) => {
      const db = getDatabase();
      const undo = new Error('isolate property case');
      const total = draws.length;
      const times = (...wanted: number[]) => draws.filter((draw) => wanted.every((n) => draw.includes(n))).length;
      const last = (...wanted: number[]) => draws.findLastIndex((draw) => wanted.every((n) => draw.includes(n)));
      try {
        withDatabaseTransaction(db, () => {
          db.prepare('DELETE FROM draws').run();
          appendDraws(draws.map(toDraw));

          const all = Array.from({ length: 60 }, (_, index) => index + 1);
          const byNumber = <T extends { number: number }>(rows: T[]) => [...rows].sort((a, b) => a.number - b.number);
          expect(byNumber(new StatisticsEngine().getNumberFrequencies()).map((row) => [row.number, row.frequency, row.lastDrawnContest, row.lastDrawnDate]))
            .toEqual(all.map((number) => [number, times(number), last(number) + 1 || null, last(number) < 0 ? null : day(last(number))]));
          expect(byNumber(new DelayAnalysisEngine().getNumberDelays()).map((row) => [row.number, row.delayDraws, row.lastDrawnDate]))
            .toEqual(all.map((number) => [number, total - 1 - last(number), last(number) < 0 ? null : day(last(number))]));

          const window = Math.ceil(total / 2);
          const recent = draws.slice(-window);
          const streaks = new StreakAnalysisEngine(window).getHotStreaks();
          expect(byNumber(streaks).map((row) => [row.number, row.recentOccurrences]))
            .toEqual(all.map((number) => [number, recent.filter((draw) => draw.includes(number)).length]));
          const intensities = streaks.map((streak) => streak.streakIntensity);
          expect(intensities).toEqual([...intensities].sort((a, b) => b - a));

          const engine = new PairAnalysisEngine();
          engine.updatePairFrequencies();
          const pairs = engine.getNumberPairs();
          expect(pairs.map((row) => [row.pair, row.frequency, row.lastSeenContest]))
            .toEqual(pairs.map(({ pair }) => [pair, times(...pair), last(...pair) + 1]));
          // Six of sixty without replacement: the second number has 5 of 59 places left.
          const expected = ({ pair: [a, b] }: { pair: [number, number] }) => (times(a) * times(b) * 5 * 60) / (total * 6 * 59);
          expect(pairs.filter((row) => Math.abs(row.expectedFrequency - expected(row)) > 0.0051)).toEqual([]);
          const allPairs = new Set(draws.flatMap((draw) => draw.flatMap((a) => draw.filter((b) => a < b).map((b) => `${a}-${b}`))));
          expect(pairs).toHaveLength(Math.min(50, allPairs.size));
          throw undo;
        });
      } catch (error) {
        if (error !== undo) throw error;
      }
    },
  }));

// a4977ca, fe8fb41, 96fe125: amounts typed or shown with the wrong separators.
it('an amount survives being written the Brazilian way, and other notations are refused', () =>
  checkProperty({
    seed: 0xb21,
    generate: (random) => integer(random, 0, 10 ** integer(random, 1, 9)),
    shrink: (cents) => [Math.floor(cents / 2)],
    check: (cents) => {
      const amount = cents / 100;
      const plain = amount.toFixed(2).replace('.', ',');
      for (const text of [formatBrl(amount), plain, ` ${plain} `]) expect(parseBrl(text)).toBe(amount);
      for (const text of [amount.toFixed(2), `-${plain}`, `${plain}0`, `${plain}x`]) expect(parseBrl(text)).toBe(0);
    },
  }));

// c179bf8, aa32a3d: dates kept as text sorted and compared wrongly.
it('a date reads the same in both notations, and no impossible date is accepted', () =>
  checkProperty({
    seed: 0xda7e,
    generate: (random) => ({ y: integer(random, 1996, 2100), m: integer(random, 0, 13), d: integer(random, 0, 32) }),
    shrink: () => [],
    check: ({ y, m, d }) => {
      const [month, date] = [m, d].map((part) => String(part).padStart(2, '0'));
      const iso = `${y}-${month}-${date}`;
      const exists = m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
      if (exists) {
        expect(formatDrawDatePtBr(iso)).toBe(`${date}/${month}/${y}`);
        expect(toIsoDate(`${date}/${month}/${y}`)).toBe(iso);
      } else {
        expect(() => toIsoDate(iso)).toThrow();
        expect(() => toIsoDate(`${date}/${month}/${y}`)).toThrow();
      }
    },
  }));

// 592d880, 3f84247: a malformed answer from CAIXA was stored, or accepted by position.
it('a CAIXA answer is stored exactly, and rejected when any field in use is malformed', async () => {
  let answer: unknown;
  vi.stubGlobal('fetch', async () => Response.json(answer));
  await checkProperty({
    seed: 0xca1a,
    generate: (random) => ({
      numbers: lotteryNumbers(random), contest: integer(random, 1, 9_999), order: integer(random, 0, 2),
      winners: integer(random, 0, 500), prize: integer(random, 0, 10 ** 9) / 100,
      bad: pick(random, [-1, 'x', null, {}] as const), field: integer(random, 0, 8),
    }),
    shrink: (value) => [{ ...value, order: 0 }, { ...value, winners: 0, prize: 0 }],
    check: async ({ numbers, contest, order, winners, prize, bad, field }) => {
      const tiers = ['6 acertos', '5 acertos', '4 acertos'].map((descricaoFaixa, index) => ({
        descricaoFaixa, faixa: index + 1, numeroDeGanhadores: winners + index, valorPremio: prize + index,
      }));
      const valid = {
        numero: contest, dataApuracao: '01/02/2020', listaDezenas: numbers.map(String), acumulado: winners === 0,
        listaRateioPremio: [...tiers.slice(order), ...tiers.slice(0, order)],
        valorArrecadado: prize, valorAcumuladoProximoConcurso: prize, valorEstimadoProximoConcurso: prize,
      };
      const read = (payload: unknown) => {
        answer = payload;
        return new CaixaAPIClient({ maxRetries: 1 }).fetchDraw(contest);
      };
      expect(await read(valid)).toMatchObject({
        contest, date: '2020-02-01', numbers: [...numbers].sort((a, b) => a - b), accumulated: winners === 0,
        winnersSena: winners, winnersQuina: winners + 1, winnersQuadra: winners + 2,
        prizeSena: prize, prizeQuina: prize + 1, prizeQuadra: prize + 2, totalCollection: prize,
      });
      const tierWith = (change: object) => valid.listaRateioPremio.map((tier, index) => (index === order ? { ...tier, ...change } : tier));
      const malformed = [
        { ...valid, numero: bad },
        { ...valid, numero: contest + 1 },
        { ...valid, dataApuracao: bad },
        { ...valid, listaDezenas: [...valid.listaDezenas.slice(1), bad] },
        { ...valid, listaDezenas: [...valid.listaDezenas.slice(1), valid.listaDezenas[1]] },
        { ...valid, listaDezenas: valid.listaDezenas.slice(1) },
        { ...valid, listaRateioPremio: tierWith({ numeroDeGanhadores: bad }) },
        { ...valid, listaRateioPremio: tierWith({ valorPremio: bad }) },
        { ...valid, listaRateioPremio: tierWith({ numeroDeGanhadores: 1.5 }) },
      ][field];
      await expect(read(malformed)).rejects.toThrow(/inválida|Invalid/);
    },
  });
});
