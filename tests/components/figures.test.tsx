import { expect, it } from 'vitest';
import { Bar, Columns } from '@/components/figures';

// The pages of tests/components/statistics-page.test.tsx check what the figures draw.
it('gives no svg any React child, so React can never stream a piece of a figure on its own', () => {
  // A deferred chunk inside <svg> is streamed as <svg style="display:none">, which the CSP refuses.
  const svgs = (node: unknown): { props: Record<string, unknown> }[] => {
    if (Array.isArray(node)) return node.flatMap(svgs);
    if (!node || typeof node !== 'object' || !('props' in node)) return [];
    const element = node as { type: unknown; props: Record<string, unknown> };
    return [...(element.type === 'svg' ? [element] : []), ...svgs(element.props['children'])];
  };
  const found = [
    ...svgs(Bar({ value: 1, max: 3 })),
    ...svgs(Columns({ columns: [{ label: '3 / 3', value: 40 }], reference: { value: 30, label: 'ref' }, label: 'x' })),
  ];
  expect(found).toHaveLength(3);
  for (const svg of found) {
    expect(svg.props['children']).toBeUndefined();
    expect(svg.props['dangerouslySetInnerHTML']).toEqual({ __html: expect.any(String) });
  }
});
