import { AlignLeft, Calendar, CheckSquare, Hash, List, ListChecks, Mail, Paperclip, Phone, ToggleRight, Type, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const ICONS: Record<string, LucideIcon> = {
  text: Type,
  textarea: AlignLeft,
  number: Hash,
  date: Calendar,
  yesno: ToggleRight,
  dropdown: List,
  pickmany: ListChecks,
  phone: Phone,
  email: Mail,
  checkbox: CheckSquare,
  file: Paperclip,
}

/** The icon of a field type: one set, one size, so every row's text starts at the same place. */
export function TypeIcon({ type, className }: { type: string; className?: string }) {
  const Icon = ICONS[type] ?? Type
  return <Icon className={cn('size-4 shrink-0', className)} aria-hidden="true" />
}
