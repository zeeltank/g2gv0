import { useId, type ReactNode } from 'react'

export type SectionName = 'accounts' | 'text' | 'link' | 'media' | 'youtube' | 'when' | 'checks'

/**
 * One step of the composer: a plain heading, one sentence about it, and its controls. The steps sit one under the other on the page itself, separated by space and a hairline, not
 * boxed one inside another. `data-section` is how a check line takes the person to the right step.
 */
export function ComposerSection({ section, title, hint, aside, children }: { section: SectionName; title: string; hint?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section data-section={section} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-3 py-6 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={`${id}-title`} className="text-base font-semibold text-foreground">{title}</h3>
        {aside}
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </section>
  )
}
