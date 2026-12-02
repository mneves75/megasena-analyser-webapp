import { getRequestNonce } from '@/src/lib/csp-nonce';

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * Multi-schema wrapper that outputs a single @graph script tag.
 * Strips individual @context from each schema and hoists it to the top level.
 */
interface MultiJsonLdProps {
  schemas: Array<Record<string, unknown>>;
  nonce?: string | null | undefined;
}

export function MultiJsonLd({ schemas, nonce }: MultiJsonLdProps): React.JSX.Element {
  const resolvedNonce = nonce !== undefined ? (nonce ?? undefined) : getRequestNonce();
  const graph = {
    '@context': 'https://schema.org',
    '@graph': schemas.map(({ '@context': _, ...rest }) => rest),
  };
  return (
    <script
      nonce={resolvedNonce}
      type="application/ld+json"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }}
    />
  );
}
