import { API_CONFIG } from '@/lib/constants';
import type { Draw } from '@/lib/draw-ingestion';
import { logger } from '@/lib/logger';
import { toIsoDate } from '@/lib/utils';
import {
  isRetryableHttpStatus,
  stepCaixaFetch,
  type CaixaAttemptOutcome,
} from '@/lib/state-machines/caixa-fetch-fsm';

interface CaixaPrizeTier {
  descricaoFaixa?: string;
  faixa?: number;
  numeroDeGanhadores?: number;
  valorPremio?: number;
}

interface CaixaRawDrawData {
  numero: number;
  dataApuracao: string;
  listaDezenas: string[];
  rateioProcessamento?: CaixaPrizeTier[];
  listaRateioPremio?: CaixaPrizeTier[];
  valorArrecadado?: number;
  valorAcumuladoConcurso?: number;
  valorAcumuladoProximoConcurso?: number;
  valorEstimadoProximoConcurso?: number;
  acumulado?: boolean;
  tipoJogo?: string;
  /** 2 marks a special contest (from 2017 on); regular contests carry 1. */
  indicadorConcursoEspecial?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateNonNegativeNumber(value: unknown, field: string): void {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new Error(
      `Resposta da CAIXA inválida: ${field} deve ser um número finito maior ou igual a zero.`
    );
  }
}

function validatePrizeTiers(value: unknown, field: string): void {
  if (typeof value === 'undefined') {
    return;
  }
  if (!Array.isArray(value)) {
    throw new Error(`Resposta da CAIXA inválida: ${field} deve ser uma lista.`);
  }

  value.forEach((tier, index) => {
    if (!isRecord(tier)) {
      throw new Error(
        `Resposta da CAIXA inválida: ${field}[${index}] deve ser um objeto.`
      );
    }
    if (typeof tier['valorPremio'] !== 'undefined') {
      validateNonNegativeNumber(tier['valorPremio'], `${field}[${index}].valorPremio`);
    }
    if (typeof tier['numeroDeGanhadores'] !== 'undefined') {
      validateNonNegativeNumber(
        tier['numeroDeGanhadores'],
        `${field}[${index}].numeroDeGanhadores`
      );
    }
  });
}

function validateMegaSenaDrawData(
  value: unknown,
  requestedContest?: number
): CaixaRawDrawData {
  if (!isRecord(value)) {
    throw new Error('Resposta da CAIXA inválida: o payload deve ser um objeto.');
  }

  const numero = value['numero'];
  if (typeof numero !== 'number' || !Number.isInteger(numero) || numero < 1) {
    throw new Error(
      'Resposta da CAIXA inválida: numero deve ser um número inteiro positivo.'
    );
  }
  if (typeof requestedContest === 'number' && numero !== requestedContest) {
    throw new Error(
      `Resposta da CAIXA inválida: concurso solicitado ${requestedContest}, recebido ${numero}.`
    );
  }

  const dataApuracao = value['dataApuracao'];
  if (typeof dataApuracao !== 'string' || dataApuracao.trim().length === 0) {
    throw new Error(
      'Resposta da CAIXA inválida: dataApuracao deve ser uma string não vazia.'
    );
  }

  const rawDezenas = value['listaDezenas'];
  if (!Array.isArray(rawDezenas) || rawDezenas.length !== 6) {
    throw new Error(
      'Resposta da CAIXA inválida: listaDezenas deve conter exatamente 6 dezenas.'
    );
  }

  const parsedDezenas = rawDezenas.map((entry, index) => {
    if (typeof entry !== 'string' && typeof entry !== 'number') {
      throw new Error(
        `Resposta da CAIXA inválida: listaDezenas[${index}] deve representar um número inteiro.`
      );
    }
    const parsed = Number(entry);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 60) {
      throw new Error(
        `Resposta da CAIXA inválida: listaDezenas[${index}] deve estar entre 1 e 60.`
      );
    }
    return parsed;
  });
  if (new Set(parsedDezenas).size !== parsedDezenas.length) {
    throw new Error(
      'Resposta da CAIXA inválida: listaDezenas deve conter dezenas distintas.'
    );
  }

  validatePrizeTiers(value['rateioProcessamento'], 'rateioProcessamento');
  validatePrizeTiers(value['listaRateioPremio'], 'listaRateioPremio');

  return {
    ...value,
    numero,
    dataApuracao,
    listaDezenas: rawDezenas.map(String),
  };
}

function normalizePrizeDescription(
  description: string | undefined,
  faixa: number | undefined
): string {
  const normalized = description?.trim().toLowerCase();

  if (faixa === 1 || normalized === 'sena' || normalized === '6 acertos') {
    return 'Sena';
  }
  if (faixa === 2 || normalized === 'quina' || normalized === '5 acertos') {
    return 'Quina';
  }
  if (faixa === 3 || normalized === 'quadra' || normalized === '4 acertos') {
    return 'Quadra';
  }

  return description?.trim() || `Faixa ${faixa ?? 'desconhecida'}`;
}

function validateWinnerCount(value: number, field: string): void {
  if (!Number.isInteger(value)) {
    throw new Error(`Resposta da CAIXA inválida: ${field} deve ser um número inteiro.`);
  }
}

/**
 * Convert a validated CAIXA payload into a storage-ready draw. Only the tiers
 * and fields that are stored are checked here; an unused tier was already
 * shape-checked by validateMegaSenaDrawData.
 */
function toDraw(raw: CaixaRawDrawData): Draw {
  const prizeBreakdown = raw.rateioProcessamento?.length
    ? raw.rateioProcessamento
    : raw.listaRateioPremio ?? [];
  // Every tier of the array in use is named, so a malformed one rejects the
  // payload wherever it sits; the first tier that maps to a name wins.
  const named = prizeBreakdown.map((entry) => ({
    ...entry,
    name: normalizePrizeDescription(entry.descricaoFaixa, entry.faixa),
  }));
  const tier = (name: string) => named.find((entry) => entry.name === name);
  const sena = tier('Sena');
  const quina = tier('Quina');
  const quadra = tier('Quadra');
  const draw: Draw = {
    contest: raw.numero,
    date: toIsoDate(raw.dataApuracao),
    numbers: raw.listaDezenas.map(Number).sort((a, b) => a - b),
    prizeSena: sena?.valorPremio ?? 0,
    winnersSena: sena?.numeroDeGanhadores ?? 0,
    prizeQuina: quina?.valorPremio ?? 0,
    winnersQuina: quina?.numeroDeGanhadores ?? 0,
    prizeQuadra: quadra?.valorPremio ?? 0,
    winnersQuadra: quadra?.numeroDeGanhadores ?? 0,
    // A non-numeric collection or estimate is ignored and stored as 0.
    totalCollection: typeof raw.valorArrecadado === 'number' ? raw.valorArrecadado : 0,
    accumulated: raw.acumulado === true,
    // The current CAIXA payload exposes carry-over value as valorAcumuladoProximoConcurso.
    accumulatedValue: raw.valorAcumuladoConcurso ?? raw.valorAcumuladoProximoConcurso ?? 0,
    nextEstimatedPrize: typeof raw.valorEstimadoProximoConcurso === 'number' ? raw.valorEstimadoProximoConcurso : 0,
    // tipoJogo is MEGA_SENA even for special contests; the indicator is what marks them.
    specialDraw: raw.indicadorConcursoEspecial === 2,
  };
  validateNonNegativeNumber(draw.totalCollection, 'valorArrecadado');
  validateNonNegativeNumber(draw.accumulatedValue, 'valorAcumuladoConcurso');
  validateNonNegativeNumber(draw.nextEstimatedPrize, 'valorEstimadoProximoConcurso');
  validateWinnerCount(draw.winnersSena, 'numeroDeGanhadores (Sena)');
  validateWinnerCount(draw.winnersQuina, 'numeroDeGanhadores (Quina)');
  validateWinnerCount(draw.winnersQuadra, 'numeroDeGanhadores (Quadra)');
  return draw;
}

// One draw is about 2 KB; a body this large means the upstream is not the draw API.
export const CAIXA_MAX_BODY_BYTES = 1024 * 1024;
// A finite ceiling keeps Retry-After below setTimeout's 2^31-1 ms limit, past which it fires at once.
export const CAIXA_DEFAULT_MAX_RETRY_DELAY_MS = 5 * 60 * 1000;

async function readCappedText(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new Error(`Response body exceeds ${maxBytes} bytes`);
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw new Error(`Response body exceeds ${maxBytes} bytes`);
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export class CaixaAPIClient {
  private baseURL: string;
  private timeout: number;
  private cache: Map<string, CaixaRawDrawData>;
  private etags: Map<string, string>;
  private maxRetries: number;
  private maxRetryDelayMs: number;

  constructor(options: { timeoutMs?: number; maxRetries?: number; maxRetryDelayMs?: number } = {}) {
    this.baseURL = API_CONFIG.CAIXA_BASE_URL;
    this.timeout = options.timeoutMs ?? API_CONFIG.REQUEST_TIMEOUT;
    this.maxRetries = options.maxRetries ?? API_CONFIG.MAX_RETRIES;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? CAIXA_DEFAULT_MAX_RETRY_DELAY_MS;
    if (!Number.isFinite(this.timeout) || this.timeout <= 0 || !Number.isInteger(this.maxRetries) || this.maxRetries < 1 ||
        this.maxRetryDelayMs <= 0 || Number.isNaN(this.maxRetryDelayMs)) {
      throw new Error('Invalid CAIXA request budget.');
    }
    this.cache = new Map();
    this.etags = new Map();
  }

  async fetchDraw(contestNumber?: number): Promise<Draw> {
    // Validate contest number if provided
    if (contestNumber !== undefined) {
      if (!Number.isInteger(contestNumber) || contestNumber < 1) {
        throw new Error(
          `Invalid contest number: ${contestNumber}. Must be a positive integer.`
        );
      }
      if (contestNumber > 10000) {
        throw new Error(
          `Invalid contest number: ${contestNumber}. Contest number too high (max 10000).`
        );
      }
    }

    const url = contestNumber
      ? `${this.baseURL}/megasena/${contestNumber}`
      : `${this.baseURL}/megasena`;

    try {
      const response = await this.fetchWithRetry(url);

      const rawData = validateMegaSenaDrawData(await response.json(), contestNumber);
      const data = toDraw(rawData);

      // Cache the result
      this.cache.set(url, rawData);

      // Store ETag for future requests
      const etag = response.headers.get('ETag');
      if (etag) {
        this.etags.set(url, etag);
      }

      return data;
    } catch (error) {
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          throw new Error(`Request timeout after ${this.timeout}ms`, { cause: error });
        }
        throw new Error(`Failed to fetch draw: ${error.message}`, { cause: error });
      }
      throw error;
    }
  }

  private async fetchWithRetry(url: string, maxRetries: number = this.maxRetries): Promise<Response> {
    let attempt = 0;

    while (attempt < maxRetries) {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const controller = new AbortController();
      let outcome: CaixaAttemptOutcome;
      let capturedError: Error | null = null;
      let okResponse: Response | null = null;

      try {
        timeoutId = setTimeout(() => {
          controller.abort();
        }, this.timeout);

        const headers: HeadersInit = {
          'Accept': 'application/json, text/plain, */*',
          'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Referer': 'https://loterias.caixa.gov.br/',
          'Origin': 'https://loterias.caixa.gov.br',
          'Sec-Fetch-Site': 'cross-site',
          'Sec-Fetch-Mode': 'cors',
          'Sec-Fetch-Dest': 'empty',
        };

        const cachedETag = this.etags.get(url);
        if (cachedETag) headers['If-None-Match'] = cachedETag;

        // The API answers directly; a redirect would steer the request to another host.
        // `manual` hands the 3xx back unfollowed, and it fails below as a non-retryable
        // HTTP error. workerd rejects `redirect: 'error'` outright.
        const response = await fetch(url, { signal: controller.signal, headers, redirect: 'manual' });

        if (response.status === 304) {
          outcome = { kind: 'http_304', hasCachedBody: this.cache.has(url) };
          capturedError = new CaixaAPIError(`HTTP 304: ${response.statusText}`, { status: 304, retryable: false });
        } else if (!response.ok) {
          const retryAfterMs = this.parseRetryAfterMs(response.headers.get('Retry-After'));
          const retryable = isRetryableHttpStatus(response.status);
          capturedError = new CaixaAPIError(`HTTP ${response.status}: ${response.statusText}`, {
            status: response.status,
            retryable,
            ...(typeof retryAfterMs === 'number' ? { retryAfterMs } : {}),
          });
          outcome = {
            kind: 'http_error',
            status: response.status,
            ...(typeof retryAfterMs === 'number' ? { retryAfterMs } : {}),
          };
        } else {
          const body = await readCappedText(response, CAIXA_MAX_BODY_BYTES);
          okResponse = new Response(body, { status: response.status, headers: response.headers });
          outcome = { kind: 'http_ok' };
        }
      } catch (error) {
        if (controller.signal.aborted) {
          capturedError = new Error(`Request timeout after ${this.timeout}ms`);
          outcome = { kind: 'timeout' };
        } else {
          capturedError = error instanceof Error ? error : new Error(String(error));
          outcome = { kind: 'network_error' };
        }
      } finally {
        if (typeof timeoutId !== 'undefined') clearTimeout(timeoutId);
      }

      const step = stepCaixaFetch({
        attempt,
        maxRetries,
        backoffMultiplier: API_CONFIG.BACKOFF_MULTIPLIER,
        maxRetryDelayMs: this.maxRetryDelayMs,
        jitterMs: Math.floor(Math.random() * 250),
        outcome,
      });

      if (step.next === 'done_ok') {
        if (okResponse) return okResponse;
        throw new Error('Unexpected missing response');
      }
      if (step.next === 'done_304_cache') {
        return new Response(JSON.stringify(this.cache.get(url)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (step.next !== 'wait_retry') {
        throw capturedError ?? new Error('Failed to fetch after retries');
      }

      logger.warn('caixa.fetch_retry', {
        attempt: attempt + 1,
        maxRetries,
        backoffDelayMs: step.delayMs,
        errorMessage: capturedError?.message ?? 'Unknown error',
        statusCode: outcome.kind === 'http_error' ? outcome.status : undefined,
        url,
      });
      await this.delay(step.delayMs);
      attempt = step.nextAttempt;
    }

    throw new Error('Failed to fetch after retries');
  }

  async fetchAllDraws(
    startContest: number = 1,
    endContest?: number,
    options: { allowPartial?: boolean } = {}
  ): Promise<Draw[]> {
    const draws: Draw[] = [];
    const failedContests: Array<{ contest: number; errorMessage: string }> = [];

    // First, get the latest draw to know the range
    if (!endContest) {
      logger.info('caixa.fetch_latest_range');
      const latestDraw = await this.fetchDraw();
      endContest = latestDraw.contest;
    }

    logger.info('caixa.fetch_range', {
      startContest,
      endContest,
    });
    const totalDraws = endContest - startContest + 1;
    let successCount = 0;
    let errorCount = 0;

    for (let contest = startContest; contest <= endContest; contest++) {
      try {
        const draw = await this.fetchDraw(contest);
        draws.push(draw);
        successCount++;

        // Progress reporting
        if (contest % 50 === 0 || contest === endContest) {
          logger.info('caixa.fetch_progress', {
            contest,
            endContest,
            successCount,
            errorCount,
          });
        }

        // Progressive rate limiting - increase delay as we fetch more, bounded
        // so a full-history pull stays a matter of minutes rather than hours.
        let delay: number = API_CONFIG.RATE_LIMIT_DELAY;
        if (successCount > API_CONFIG.PROGRESSIVE_DELAY_THRESHOLD) {
          const progressiveBatches = Math.floor(
            (successCount - API_CONFIG.PROGRESSIVE_DELAY_THRESHOLD) / 100
          );
          delay = Math.min(
            delay + progressiveBatches * API_CONFIG.PROGRESSIVE_DELAY_INCREMENT,
            API_CONFIG.PROGRESSIVE_DELAY_MAX
          );
        }

        await this.delay(delay);
      } catch (error) {
        errorCount++;
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        failedContests.push({ contest, errorMessage: errorMsg });
        logger.error('caixa.fetch_draw_failed', error, {
          contest,
          endContest,
          errorMessage: errorMsg,
        });

        // Add extra delay after errors to avoid triggering rate limits
        await this.delay(API_CONFIG.RATE_LIMIT_DELAY * 3);
        if (!options.allowPartial) {
          throw new Error(
            `Failed to fetch complete draw range; contest ${contest} failed: ${errorMsg}`,
            { cause: error }
          );
        }
      }
    }

    logger.info('caixa.fetch_complete', {
      startContest,
      endContest,
      totalDraws,
      successCount,
      errorCount,
      failedContests: failedContests.map((failure) => failure.contest),
    });
    return draws;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private parseRetryAfterMs(retryAfter: string | null): number | undefined {
    if (!retryAfter) return undefined;
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
    const dateMs = Date.parse(retryAfter);
    if (!Number.isNaN(dateMs)) {
      const delta = dateMs - Date.now();
      if (delta > 0) return delta;
    }
    return undefined;
  }
}

export const caixaClient = new CaixaAPIClient();

class CaixaAPIError extends Error {
  status?: number;
  retryable: boolean;
  retryAfterMs?: number;

  constructor(message: string, options: { status?: number; retryable: boolean; retryAfterMs?: number }) {
    super(message);
    this.name = 'CaixaAPIError';
    this.retryable = options.retryable;
    if (typeof options.status === 'number') {
      this.status = options.status;
    }
    if (typeof options.retryAfterMs === 'number') {
      this.retryAfterMs = options.retryAfterMs;
    }
  }
}
