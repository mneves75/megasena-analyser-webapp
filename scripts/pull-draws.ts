/**
 * Adds to `data/draws.jsonl` the contests CAIXA has published since its last line.
 *
 *   bun run draws:pull
 *
 * CAIXA refuses some networks (HTTP 403), so run it where it answers. The first answer that is not
 * a complete draw stops the run. The lines before it are right, and the next run goes on from there.
 */
import { appendFileSync } from 'node:fs';
import { draws, type Draw, type Tier } from '../src/archive';
import { isDay } from '../src/format';

const API = 'https://servicebus3.caixa.gov.br/portaldeloterias/api/megasena';

/** What CAIXA's own lottery pages send. */
const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Referer: 'https://loterias.caixa.gov.br/',
  Origin: 'https://loterias.caixa.gov.br',
  'Sec-Fetch-Site': 'cross-site',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Dest': 'empty',
};

type Json = Record<string, unknown>;

/** The line of the archive for `contest`. Any other answer, or an incomplete one, is an error. */
export function toLine(answer: unknown, contest: number): string {
  const draw = Object(answer) as Json;
  const must = (holds: boolean, what: string) => {
    if (!holds) throw new Error(`Concurso ${contest}: a resposta da CAIXA tem ${what}.`);
  };
  /** Nothing and zero are both how CAIXA says that it has no figure. */
  const amount = (value: unknown, name: string) => {
    must(Number.isFinite(value ?? 0) && Number(value ?? 0) >= 0, `${name} inválido`);
    return Number(value ?? 0) || null;
  };

  must(draw['numero'] === contest, 'outro concurso');
  const day = String(draw['dataApuracao']).split('/').toReversed().join('-');
  must(isDay(day), 'data inválida');

  const numbers = [draw['listaDezenas']].flat().map((entry) => Number(/^\d+$/.exec(String(entry))?.[0])).toSorted((a, b) => a - b);
  must(numbers.length === 6 && numbers.every((number, index) => number > (numbers[index - 1] ?? 0) && number <= 60), 'dezenas inválidas');

  const tiers = [1, 2, 3].map((level) => {
    const tier = ([draw['listaRateioPremio']].flat() as (Json | null | undefined)[]).find((candidate) => candidate?.['faixa'] === level);
    const winners = tier?.['numeroDeGanhadores'] as number;
    const prize = amount(tier?.['valorPremio'], `prêmio da faixa ${level}`) ?? 0;
    must(Number.isInteger(winners) && winners >= 0 && (winners > 0) === (prize > 0), `rateio incoerente na faixa ${level}`);
    return { winners, prize };
  }) as [Tier, Tier, Tier];
  const [sena, quina, quadra] = tiers;
  // Thousands of bets get four numbers right in every contest, so none means that the prizes are not out yet.
  must(quadra.winners > 0, 'o rateio ainda incompleto');
  must(draw['acumulado'] === (sena.winners === 0), 'acúmulo que contradiz o número de ganhadores');

  return JSON.stringify({
    contestNumber: contest, drawDate: day, numbers, sena, quina, quadra, accumulated: sena.winners === 0,
    accumulatedValue: amount(draw['valorAcumuladoProximoConcurso'], 'valor acumulado'),
    nextEstimatedPrize: amount(draw['valorEstimadoProximoConcurso'], 'valor estimado'),
    totalCollection: amount(draw['valorArrecadado'], 'valor arrecadado'),
  } satisfies Draw);
}

async function read(path: string): Promise<unknown> {
  await Bun.sleep(1000);
  const answer = await fetch(API + path, { headers: HEADERS, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`A CAIXA respondeu HTTP ${answer.status}.`);
  return answer.json();
}

if (import.meta.main) {
  const { numero: latest } = await read('') as Json;
  if (!Number.isInteger(latest)) throw new Error('A CAIXA não informou o último concurso.');
  for (let contest = draws.length + 1; contest <= Number(latest); contest++) {
    // oxlint-disable-next-line no-await-in-loop -- one request at a time, a second apart
    const line = toLine(await read(`/${contest}`), contest);
    appendFileSync(`${import.meta.dirname}/../data/draws.jsonl`, `${line}\n`);
    console.log(line);
  }
  console.log(`O arquivo vai até o concurso ${Math.max(draws.length, Number(latest))}.`);
}
