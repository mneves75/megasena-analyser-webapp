import { buttonVariants } from '@/components/ui/button';
import { pt } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const linkClass =
  'focus-ring rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:ring-offset-tint';

/**
 * Storage disclosure rendered in the document flow, between the header and
 * the page: one line (the short statement and the button), with the
 * key-by-key text and the links inside a native disclosure.
 *
 * It used to be a fixed bottom bar, which sat on top of the generator's submit
 * button and the home hero's last-draw numbers until the visitor dismissed it.
 * In flow it pushes the page down instead of covering a control, which is the
 * only placement that holds at every breakpoint and zoom level.
 *
 * Every page carries it. For a visitor who already read it, `ThemeScript` sets
 * `data-privacy-ack="1"` on `<html>` before the first paint and CSS hides it;
 * the button is handled by `src/lib/site-controls.ts`.
 */
export function StorageDisclosure(): React.JSX.Element {
  return (
    <div
      data-storage-disclosure=""
      role="region"
      aria-label={pt.storageBanner.ariaLabel}
      className="border-b border-border bg-tint"
    >
      <div className="page flex items-start gap-3 py-1.5">
        <details className="group min-w-0 flex-1 text-sm">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm focus-ring focus-visible:ring-offset-tint [&::-webkit-details-marker]:hidden">
            <span>
              <span className="font-semibold text-foreground">{pt.storageBanner.title}.</span>{' '}
              <span className="text-muted-foreground">{pt.storageBanner.summary}</span>
            </span>
            <span
              aria-hidden
              className="disclosure-chevron text-primary transition-transform duration-200 ease-out-quint group-open:rotate-180"
            />
          </summary>
          <div className="max-w-[68ch] space-y-1 pb-3 text-xs text-muted-foreground">
            <p>{pt.storageBanner.body}</p>
            <p>
              <a href={pt.storageBanner.learnMoreHref} className={linkClass}>
                {pt.storageBanner.learnMore}
              </a>
              <span aria-hidden> · </span>
              <a href={pt.storageBanner.rightsLinkHref} className={linkClass}>
                {pt.storageBanner.rightsLink}
              </a>
            </p>
          </div>
        </details>
        <button
          type="button"
          data-action="dismiss-notice"
          className={cn(buttonVariants({ size: 'sm' }), 'shrink-0')}
        >
          {pt.storageBanner.accept}
        </button>
      </div>
    </div>
  );
}
