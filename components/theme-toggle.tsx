import { Moon, Sun } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { pt } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const ICON = 'h-5 w-5 transition-[rotate,scale,opacity] duration-200 ease-out-quint';

/** Handled by `src/lib/site-controls.ts`; the icon follows the class on `<html>`. */
export function ThemeToggle(): React.JSX.Element {
  return (
    <button
      type="button"
      data-action="toggle-theme"
      aria-label={pt.theme.toggle}
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative')}
    >
      <Sun className={cn(ICON, 'dark:-rotate-90 dark:scale-75 dark:opacity-0')} />
      <Moon className={cn(ICON, 'absolute rotate-90 scale-75 opacity-0 dark:rotate-0 dark:scale-100 dark:opacity-100')} />
    </button>
  );
}
