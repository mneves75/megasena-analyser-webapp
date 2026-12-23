export interface StatisticsSection {
  id: string;
  label: string;
}

/**
 * Sticky, horizontally scrollable section index for the statistics page.
 * `src/lib/site-controls.ts` moves `aria-current` to the section in view.
 */
export function SectionNav({ sections }: { sections: StatisticsSection[] }): React.ReactNode {
  if (sections.length === 0) return null;

  return (
    <nav
      aria-label="Seções da análise"
      data-section-nav=""
      className="sticky top-[var(--app-header-height,4rem)] z-30 -mx-4 border-b border-border bg-background px-4"
    >
      <ul className="flex gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {sections.map((section, index) => (
          <li key={section.id} className="shrink-0">
            <a
              href={`#${section.id}`}
              aria-current={index === 0 ? 'true' : undefined}
              className="inline-flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground transition-smooth hover:text-foreground focus-ring-inset aria-[current=true]:border-primary aria-[current=true]:text-foreground"
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
