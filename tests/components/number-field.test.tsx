import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { NumberField } from '@/components/number-field';

it.each([
  ['struck numbers', { struck: [4, 15, 60] }, ['04', '15', '60'], []],
  ['links to their pages', { struck: [7, 8], linked: true }, ['07', '08'], ['/numeros/7', '/numeros/8']],
  ['the ringed number, struck or not', { struck: [1, 2], ringed: 33 }, ['01', '02', '33'], []],
  ['nothing on an empty field', { struck: [] }, [], []],
])('draws all sixty cells and exposes only %s', (_name, props, exposed, links) => {
  render(<NumberField {...props} label="Dezenas" />);
  const list = screen.getByRole('list', { name: 'Dezenas' });
  expect(list.querySelectorAll('li')).toHaveLength(60);
  expect(within(list).queryAllByRole('listitem').map((cell) => cell.textContent)).toEqual(exposed);
  expect(within(list).queryAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(links);
});
