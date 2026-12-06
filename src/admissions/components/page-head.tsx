// The page head every signed-in page opens with (S-frame; ported from the platform's PageHeader in parts.tsx): the title
// and, on the same line, what the page is for. Kept to one line so the work starts near the top of the screen; the
// eyebrow (the sidebar group) is for screen readers only, since the lit sidebar door already shows it.
export function PageHead({ eyebrow, title, purpose }: { eyebrow: string; title: string; purpose: string }) {
  return (
    <header data-page-head className="flex flex-wrap items-baseline gap-x-[var(--space-3)] gap-y-[var(--space-0)] pb-[var(--space-1)]">
      <span className="sr-only">{eyebrow}</span>
      <h1 className="font-[family-name:var(--font-title-page)] text-title-page font-[number:var(--weight-title-page)] text-[var(--ink)]">
        {title}
      </h1>
      <p data-purpose className="max-w-[70ch] text-caption text-[var(--ink-muted)]">
        {purpose}
      </p>
    </header>
  );
}
