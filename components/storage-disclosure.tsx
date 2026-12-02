'use client';

import { useState, useSyncExternalStore } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { pt } from '@/lib/i18n';
import { PRIVACY_ACK_KEY as STORAGE_KEY, PRIVACY_ACK_VERSION as STORAGE_VERSION } from '@/lib/privacy-ack';

function subscribe(callback: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {
      /* noop */
    };
  }
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function getClientSnapshot(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Render the disclosure in SSR so first-time visitors see it at paint 0 (0 CLS).
 * Returning visitors have `data-privacy-ack="1"` set pre-paint by ThemeScript,
 * hiding `[data-storage-disclosure]` via CSS until hydration unmounts it.
 */
function getServerSnapshot(): string {
  return '';
}

/**
 * Storage disclosure rendered in the document flow, between the header and
 * the page: one line (the short statement and the button), with the
 * key-by-key text and the links inside a native disclosure.
 *
 * It used to be a fixed bottom bar, which sat on top of the generator's submit
 * button and the home hero's last-draw numbers until the visitor dismissed it.
 * In flow it pushes the page down instead of covering a control, which is the
 * only placement that holds at every breakpoint and zoom level.
 */
export function StorageDisclosure(): React.ReactElement | null {
  const ack = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  const [dismissed, setDismissed] = useState(false);

  if (dismissed || ack === STORAGE_VERSION) {
    return null;
  }

  const handleAccept = (): void => {
    try {
      document.documentElement.dataset['privacyAck'] = '1';
      window.localStorage.setItem(STORAGE_KEY, STORAGE_VERSION);
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    } catch {
      // Storage may be blocked; dismiss in-memory regardless.
    }
    setDismissed(true);
  };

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
              <Link
                to={pt.storageBanner.learnMoreHref}
                className="focus-ring rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:ring-offset-tint"
              >
                {pt.storageBanner.learnMore}
              </Link>
              <span aria-hidden> · </span>
              <Link
                to={pt.storageBanner.rightsLinkHref}
                className="focus-ring rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:ring-offset-tint"
              >
                {pt.storageBanner.rightsLink}
              </Link>
            </p>
          </div>
        </details>
        <Button size="sm" onClick={handleAccept} className="shrink-0">
          {pt.storageBanner.accept}
        </Button>
      </div>
    </div>
  );
}
