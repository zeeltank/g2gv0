import type { ReactNode } from 'react'
import { FileText, Globe, PencilLine, Search, Sparkles, Upload } from 'lucide-react'
import { PlatformFacebookIcon, PlatformInstagramIcon, PlatformLinkedInIcon, PlatformYouTubeIcon } from '@/components/domain/signals/platform-icons'
import { Badge } from '@/components/ui/badge'
import { type SourceKind } from '@/lib/signals/signal-card-model'
import { cn } from '@/lib/utils'

/** The small parts of the canonical signal card: a source icon, a titled section, and a label/value row that says "Not available" instead of staying blank. */

/** The icon of the source kind: the platform's own for LinkedIn, Facebook, Instagram and YouTube; a neutral one for everything else. Decorative (the name is beside it). */
export function SourceIcon({ kind, className = 'size-3.5' }: { kind: SourceKind; className?: string }) {
  switch (kind) {
    case 'linkedin': return <PlatformLinkedInIcon className={className} />
    case 'facebook': return <PlatformFacebookIcon className={className} />
    case 'instagram': return <PlatformInstagramIcon className={className} />
    case 'youtube': return <PlatformYouTubeIcon className={className} />
    case 'ai': return <Sparkles className={className} aria-hidden="true" />
    case 'document': return <Upload className={className} aria-hidden="true" />
    case 'research': return <Search className={className} aria-hidden="true" />
    case 'manual': return <PencilLine className={className} aria-hidden="true" />
    case 'import': return <FileText className={className} aria-hidden="true" />
    default: return <Globe className={className} aria-hidden="true" />
  }
}

/** One titled section of the expanded card. `tone` keeps what the source said ('source') visibly apart from our own reading ('reading'). */
export function SectionBlock({ id, title, hint, tone = 'plain', show = true, children }: { id: string; title: string; hint?: string; tone?: 'plain' | 'source' | 'reading'; show?: boolean; children: ReactNode }) {
  if (!show) return null
  const look = tone === 'source' ? 'border-l-4 border-emerald-500/50 bg-muted/40' : tone === 'reading' ? 'bg-primary/5' : 'border border-border/60'
  return (
    <section aria-labelledby={id} data-section={id.split('-').pop()} className={cn('space-y-2 rounded-xl p-3', look)}>
      <div>
        <h3 id={id} className="text-xs font-semibold uppercase tracking-wide text-foreground">{title}</h3>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/** A label and its value. A row whose value is missing is not rendered at all, unless `missing` words are given. */
export function Row({ label, value, missing, children }: { label: string; value?: ReactNode; missing?: string; children?: ReactNode }) {
  const shown = children ?? value
  const empty = shown === null || shown === undefined || shown === false || shown === ''
  if (empty && missing === undefined) return null
  return (
    <div className="flex flex-col gap-0.5 text-sm sm:flex-row sm:items-baseline sm:gap-3">
      <dt className="w-40 shrink-0 text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 break-words', empty && 'text-muted-foreground')}>{empty ? missing : shown}</dd>
    </div>
  )
}

const CLAIM: Record<string, { label: string; className: string }> = {
  confirmed: { label: 'Confirmed by the source', className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  inference: { label: 'Inference: our reading', className: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300' },
  hypothesis: { label: 'Hypothesis: not backed by the source', className: 'border-slate-400/50 bg-muted text-muted-foreground' },
}

/** The claim level as three different looks and three different sentences: an inference or a hypothesis never reads as confirmed. */
export function ClaimBadge({ level }: { level: string | null | undefined }) {
  const claim = level ? CLAIM[level] : undefined
  if (!level) return null
  return <Badge variant="outline" className={claim?.className} data-claim={level}>{claim?.label ?? level}</Badge>
}

const CLAIM_TAG: Record<string, { label: string; title: string }> = {
  confirmed: { label: 'Confirmed', title: 'The source itself states this.' },
  inference: { label: 'Our estimate', title: 'Our reading of the source: it is not stated outright.' },
  hypothesis: { label: 'Our estimate', title: 'A possible need not backed by the source yet.' },
}

/** One short tag on the card: "Confirmed" (the source states it) or "Our estimate" (an inference or a hypothesis). Same three looks as ClaimBadge, so an estimate never reads as a fact. Nothing when the level is unknown. */
export function ClaimTag({ level }: { level: string | null | undefined }) {
  if (!level || !CLAIM[level] || !CLAIM_TAG[level]) return null
  return <Badge variant="outline" className={CLAIM[level].className} data-claim={level} data-testid="card-claim" title={CLAIM_TAG[level].title}>{CLAIM_TAG[level].label}</Badge>
}
