/** The pieces pages are made of: plain functions that return finished HTML. */
import type { Child } from 'hono/jsx';
import type { Draw } from './archive';
import { date, dezena, senaResult } from './format';

const NUMBERS = Array.from({ length: 60 }, (_, index) => index + 1);

export const NumberLink = ({ of }: { of: number }) => <a class="n" href={`/numeros/${of}`}>{dezena(of)}</a>;
export const ContestLink = ({ of }: { of: number }) => <a href={`/concurso/${of}`}>{of}</a>;

/** The page's heading. "Mega-Sena" never breaks at its hyphen. */
export const Title = ({ text }: { text: string }) => (
  <h1>{text.split(/(Mega-Sena)/).map((part) => (part === 'Mega-Sena' ? <span>{part}</span> : part))}</h1>
);

export const Section = ({ id, title, children }: { id: string; title: string; children: Child }) => (
  <section id={id}><h2>{title}</h2>{children}</section>
);

/** The sixty numbers as on the paper slip, with some of them struck. Only those are read aloud. */
export const Field = ({ struck, ring, label }: { struck: readonly number[]; ring?: number; label: string }) => (
  <ol class="field" aria-label={label}>
    {NUMBERS.map((number) => {
      if (struck.includes(number)) return <li><a href={`/numeros/${number}`}>{dezena(number)}</a></li>;
      return number === ring ? <li class="ring">{dezena(number)}</li> : <li aria-hidden="true">{dezena(number)}</li>;
    })}
  </ol>
);

export interface Fact {
  term: string;
  value: Child;
  hint?: string | undefined;
}

export const Facts = ({ facts }: { facts: readonly Fact[] }) => (
  <dl class="facts">
    {facts.map(({ term, value, hint }) => <div><dt>{term}</dt><dd>{value}</dd>{hint && <dd>{hint}</dd>}</div>)}
  </dl>
);

export interface Column<Row> {
  head: Child;
  /** Share of the table's width, in percent. Fixed, so nothing moves while a long table arrives. */
  width: number;
  /** Figures line up on the right. */
  right?: boolean;
  cell: (row: Row) => Child;
}

/** The first column names the row. */
export const Table = <Row,>({ caption, columns, rows }: { caption: string; columns: readonly Column<Row>[]; rows: readonly Row[] }) => (
  <div class="table"><table>
    <caption>{caption}</caption>
    <colgroup>{columns.map(({ width }) => <col width={`${width}%`} />)}</colgroup>
    <thead><tr>{columns.map(({ head, right }) => <th scope="col" class={right ? 'r' : undefined}>{head}</th>)}</tr></thead>
    <tbody>
      {rows.map((row) => (
        <tr>{columns.map(({ cell, right }, index) => (index === 0
          ? <th scope="row">{cell(row)}</th>
          : <td class={right ? 'r' : undefined}>{cell(row)}</td>))}
        </tr>
      ))}
    </tbody>
  </table></div>
);

/** The numbers of a draw, and under or beside them what it paid. */
export const Numbers = ({ of, children }: { of: readonly number[]; children: Child }) => (
  <><span class="six">{of.map(dezena).join(' ')}</span><small>{children}</small></>
);

export const SENA_RESULT = 'Prêmio por aposta e ganhadoras';
export const DrawsTable = ({ caption, draws }: { caption: string; draws: readonly Draw[] }) => (
  <Table caption={caption} rows={draws} columns={[
    { head: 'Concurso', width: 30, cell: (draw) => <><ContestLink of={draw.contestNumber} /><small>{date(draw.drawDate)}</small></> },
    { head: <>Dezenas<small>{SENA_RESULT}</small></>, width: 70, cell: (draw) => <Numbers of={draw.numbers}>{senaResult(draw)}</Numbers> },
  ]} />
);

/** Short entries side by side, as many as fit. */
export const Tiles = <Item,>({ items, cell }: { items: readonly Item[]; cell: (item: Item) => Child }) => (
  <ul class="tiles">{items.map((item) => <li>{cell(item)}</li>)}</ul>
);

/** The first ten by some measure, with bars from zero to the largest of all. Equal values share a position. */
export const Ranking = <Row extends { number: number } | { pair: readonly number[] }>({ rows, value, detail }: {
  rows: readonly Row[];
  value: (row: Row) => number;
  detail: (row: Row) => string;
}) => {
  const values = rows.map(value);
  const max = Math.max(...values);
  return (
    <ol class="ranking">
      {rows.slice(0, 10).map((row) => (
        <li>
          <small>{values.indexOf(value(row)) + 1}º</small>
          <span>{('pair' in row ? row.pair : [row.number]).map((number) => <NumberLink of={number} />)}</span>
          <meter aria-hidden="true" max={max} value={value(row)} />
          <span>{detail(row)}</span>
        </li>
      ))}
    </ol>
  );
};

/** Bars from zero, with an optional dashed line across them. */
const Plot = ({ values, bar, line, label }: { values: readonly number[]; bar: number; line?: number | undefined; label?: string }) => {
  const top = Math.max(...values);
  const y = (value: number) => Math.round((1 - value / top) * 1000) / 10;
  return (
    <svg role={label && 'img'} aria-label={label} aria-hidden={label ? undefined : 'true'} viewBox={`0 0 ${values.length} 100`} preserveAspectRatio="none">
      <path d={values.map((value, index) => `M${index + (1 - bar) / 2} 100V${y(value)}h${bar}V100`).join('')} />
      {line !== undefined && <path class="line" d={`M0 ${y(line)}h${values.length}`} />}
    </svg>
  );
};

/** A few bars, each with its name and value in text. */
export const Columns = ({ bars }: { bars: readonly { name: string; value: number; text: string }[] }) => (
  <figure class="chart">
    <Plot values={bars.map(({ value }) => value)} bar={0.5} />
    <ol class={`c${bars.length}`}>{bars.map(({ name, text }) => <li>{name}<small>{text}</small></li>)}</ol>
  </figure>
);

/** The shape of many values, described in words. Only its two ends are marked. */
export const Profile = ({ values, line, ends, label, children }: {
  values: readonly number[];
  line?: number;
  ends: readonly [string, string];
  label: string;
  children: Child;
}) => (
  <figure class="chart">
    <Plot values={values} bar={0.8} line={line} label={label} />
    <p aria-hidden="true"><small>{ends[0]}</small><small>{ends[1]}</small></p>
    <figcaption>{children}</figcaption>
  </figure>
);

/** Every number with its count, stronger the more often it came up. */
export const Heat = ({ numbers, label }: { numbers: readonly { number: number; frequency: number }[]; label: string }) => {
  const counts = numbers.map(({ frequency }) => frequency);
  const min = Math.min(...counts);
  const band = (Math.max(...counts) - min) / 4;
  return (
    <figure>
      <ol class="heat" aria-label={label}>
        {numbers.map(({ number, frequency }) => (
          <li class={`h${Math.min(3, Math.floor((frequency - min) / band))}`}><NumberLink of={number} /><small>{frequency}</small></li>
        ))}
      </ol>
      <figcaption>Embaixo de cada dezena, quantas vezes ela saiu. Quanto mais forte a cor, mais vezes.</figcaption>
    </figure>
  );
};

type Neighbour = readonly [label: string, path: string, name: string] | false | null;

export const Pager = ({ label, previous, next }: { label: string; previous: Neighbour; next: Neighbour }) => (
  <nav class="pager" aria-label={label}>
    {previous && <a rel="prev" href={previous[1]}><small>{previous[0]}</small>{previous[2]}</a>}
    {next && <a rel="next" href={next[1]}><small>{next[0]}</small>{next[2]}</a>}
  </nav>
);

export const Links = ({ label, links }: { label: string; links: readonly (readonly [path: string, text: string] | false)[] }) => (
  <nav class="links" aria-label={label}>{links.map((link) => link && <a href={link[0]}>{link[1]}</a>)}</nav>
);

/** Every page with figures says that they predict nothing. */
export const Note = ({ children }: { children?: Child }) => (
  <p class="note">
    <strong>Nota.</strong>{' '}
    {children ?? 'A Mega-Sena é aleatória: cada concurso é independente e nenhum dado histórico prevê o próximo resultado.'}{' '}
    <a href="/about">Como os dados são calculados</a>
  </p>
);

export const Source = ({ through }: { through: Draw }) => (
  <p class="source">Fonte: CAIXA Econômica Federal. Dados até o concurso {through.contestNumber} ({date(through.drawDate)}).</p>
);
