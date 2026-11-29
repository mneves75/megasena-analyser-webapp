import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from '@/components/seo/json-ld';

describe('serializeJsonLd', () => {
  it('escapa tags para impedir fechamento prematuro de script', () => {
    const serialized = serializeJsonLd({
      name: '</script><script>alert(1)</script>',
    });

    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).not.toContain('</script>');
  });

  it('escapa &, > e os separadores U+2028/U+2029 sem alterar o valor decodificado', () => {
    const value = { name: 'a & b > c \u2028 d \u2029 e' };
    const serialized = serializeJsonLd(value);

    expect(serialized).not.toMatch(/[&>\u2028\u2029]/);
    expect(JSON.parse(serialized)).toEqual(value);
  });
});
