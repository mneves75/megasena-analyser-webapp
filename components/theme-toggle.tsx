import { Moon, Sun } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { pt } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Handled by `src/lib/site-controls.ts`; the icon follows the class on `<html>`. */
export function ThemeToggle(): React.JSX.Element {
  return (
    <button
      type="button"
      data-action="toggle-theme"
      aria-label={pt.theme.toggle}
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative')}
    >
      <Sun className="h-5 w-5 transition-transform dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-transform dark:rotate-0 dark:scale-100" />
    </button>
  );
}
