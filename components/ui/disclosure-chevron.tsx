import { cn } from '@/lib/utils';

/** Put it before the summary's text: at the far edge from the start, it never moves or rewraps text that arrives later. */
export function DisclosureChevron({ className }: { className?: string }): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'disclosure-chevron order-last ml-auto text-primary transition-transform duration-200 ease-out-quint group-open:rotate-180',
        className
      )}
    />
  );
}
