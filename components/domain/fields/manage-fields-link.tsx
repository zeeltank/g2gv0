'use client'

import { cn } from '@/lib/utils'

/**
 * The line a form shows to a person who may change its custom fields: where to go to ask for something the form does not ask. One wording and one address for every form (Add
 * Employee, Apply Leave, ...), so a person who has met it once knows it everywhere. It opens Field settings on THIS record and THIS screen, in a new tab: what has been typed
 * stays. Show it only when the form's own fields reply says `can_manage`; anybody else would be sent to a page that refuses them.
 */
export function ManageFieldsLink({ entity, surface, className }: { entity: string; surface: 'create' | 'edit'; className?: string }) {
  return (
    <p className={cn('text-xs text-muted-foreground', className)}>
      Need to ask for something this form does not?{' '}
      <a
        href={`/platform-services/fields-configuration?entity=${encodeURIComponent(entity)}&surface=${surface}`}
        target="_blank"
        rel="noreferrer"
        className="text-primary underline underline-offset-2"
      >
        Add or change custom fields
      </a>{' '}
      (opens in a new tab, so what you have typed here stays).
    </p>
  )
}
