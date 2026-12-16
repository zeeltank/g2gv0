import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

/**
 * One icon, one size, one stroke: 16 px and a 1.5 stroke everywhere in the Process builder, in the colour of the text it sits beside. Never decoration a screen reader reads out.
 */
export function Glyph({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <Icon className={cn('size-4 shrink-0', className)} strokeWidth={1.5} aria-hidden="true" />
}
