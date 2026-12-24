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

/** The fields of an answer, whatever it is: a text or `null` has none. */
const fields = (value: unknown): Record<string, unknown> => Object(value);

/** The draw after `previous`. An answer about another one, or an incomplete one, is an error. */
export function toDraw(answer: unknown, previous: Pick<Draw, 'contestNumber' | 'drawDate'>): Draw {
  const draw = fields(answer);
  const contestNumber = previous.contestNumber + 1;
  const must: (holds: boolean, what: string) => asserts holds = (holds, what) => {
    if (!holds) throw new Error(`Concurso ${contestNumber}: a resposta da CAIXA tem ${what}.`);
  };
  /** Nothing and zero are both how CAIXA says that it has no figure. */
  const amount = (value: unknown, name: string) => {
    must(Number.isFinite(value ?? 0) && Number(value ?? 0) >= 0, `${name} inválido`);
    return Number(value ?? 0) || null;
  };
  const tier = (level: number): Tier => {
    const { numeroDeGanhadores: winners, valorPremio } = fields([draw['listaRateioPremio']].flat().find((candidate) => fields(candidate)['faixa'] === level));
    const prize = amount(valorPremio, `prêmio da faixa ${level}`) ?? 0;
    must(typeof winners === 'number' && Number.isInteger(winners) && winners >= 0 && (winners > 0) === (prize > 0), `rateio incoerente na faixa ${level}`);
    return { winners, prize };
  };

  must(draw['numero'] === contestNumber, 'outro concurso');
  const drawDate = String(draw['dataApuracao']).split('/').toReversed().join('-');
  must(isDay(drawDate) && drawDate > previous.drawDate && Date.parse(drawDate) <= Date.now(), 'data que não existe, fora de ordem ou futura');

  const numbers = [draw['listaDezenas']].flat().map((entry) => Number(/^\d+$/.exec(String(entry))?.[0])).toSorted((a, b) => a - b);
  must(numbers.length === 6 && numbers.every((number, index) => number > (numbers[index - 1] ?? 0) && number <= 60), 'dezenas inválidas');

  const [sena, quina, quadra] = [tier(1), tier(2), tier(3)];
  // Thousands of bets get four numbers right in every contest, so none means that the prizes are not out yet.
  must(quadra.winners > 0, 'o rateio ainda incompleto');
  must(draw['acumulado'] === (sena.winners === 0), 'acúmulo que contradiz o número de ganhadores');

  return {
    contestNumber, drawDate, numbers, sena, quina, quadra, accumulated: sena.winners === 0,
    accumulatedValue: amount(draw['valorAcumuladoProximoConcurso'], 'valor acumulado'),
    nextEstimatedPrize: amount(draw['valorEstimadoProximoConcurso'], 'valor estimado'),
    totalCollection: amount(draw['valorArrecadado'], 'valor arrecadado'),
  };
}

async function read(path: string): Promise<unknown> {
  await Bun.sleep(1000);
  const answer = await fetch(API + path, { headers: HEADERS, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`A CAIXA respondeu HTTP ${answer.status}.`);
  return answer.json();
}

if (import.meta.main) {
  const { numero: latest } = fields(await read(''));
  if (!Number.isInteger(latest)) throw new Error('A CAIXA não informou o último concurso.');
  let last = draws.at(-1)!;
  while (last.contestNumber < Number(latest)) {
    // oxlint-disable-next-line no-await-in-loop -- one request at a time, a second apart
    last = toDraw(await read(`/${last.contestNumber + 1}`), last);
    const line = JSON.stringify(last);
    appendFileSync(`${import.meta.dirname}/../data/draws.jsonl`, `${line}\n`);
    console.log(line);
  }
  console.log(`O arquivo vai até o concurso ${last.contestNumber}.`);
}
