import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface RightsRequestTemplateProps {
  title: string;
  body: string;
  copyLabel: string;
  copiedLabel: string;
  channel: string;
}

const TEXT_ID = 'rights-request-text';

/** The copy button is handled by `src/lib/site-controls.ts`. */
export function RightsRequestTemplate({
  title,
  body,
  copyLabel,
  copiedLabel,
  channel,
}: RightsRequestTemplateProps): React.JSX.Element {
  const mailtoHref = `mailto:${channel}?subject=${encodeURIComponent(
    'Solicitação LGPD'
  )}&body=${encodeURIComponent(body)}`;

  return (
    <section className="min-w-0 space-y-3">
      <h2>{title}</h2>
      <pre
        id={TEXT_ID}
        className="max-w-full overflow-x-auto whitespace-pre-wrap break-words border-y border-border py-3 text-xs text-muted-foreground"
      >
        {body}
      </pre>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        {/* Both labels share one cell, the wider first, so the button never changes width. */}
        <button
          type="button"
          data-action="copy"
          data-copy-from={TEXT_ID}
          aria-live="polite"
          className={cn(buttonVariants({ variant: 'outline' }), 'group')}
        >
          <span className="grid">
            <span className="invisible col-start-1 row-start-1 group-data-[copied]:visible">
              {copiedLabel}
            </span>
            <span className="col-start-1 row-start-1 group-data-[copied]:invisible">
              {copyLabel}
            </span>
          </span>
        </button>
        <a href={mailtoHref} className="min-w-0 break-all">
          {channel}
        </a>
      </div>
    </section>
  );
}
