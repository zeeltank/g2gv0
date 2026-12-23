'use client'

/**
 * Talent > Administration > Templates: the offer letter templates of the organisation.
 *
 * The list shows each template's title, whether it is active or archived, how many offers use it and when it last changed. "New template" or a title opens the
 * side sheet where the letter is written (offer-templates-editor.tsx). Until a template is added, offers use the standard letter.
 *
 * Reading is open to everyone who can open Administration (an auditor or an executive may look); changing a template is for an administrator or HR. Those who may only
 * read are not offered "New template", and the sheet opens as a read-only view; a server that refuses a write anyway (a role changed mid-visit) is answered in words.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/hooks/use-auth'
import { useOfferTemplates } from '@/hooks/use-offer-templates'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { formatDay } from '@/lib/talent/my-format'
import { accessDeniedText } from '../onboarding/screen-access'
import type { OfferTemplateRow } from '@/services/talent/offer-templates'
import { isHrAdmin } from '@/types/role'
import { OfferTemplateEditor, type EditorTarget } from './offer-templates-editor'

export const TEMPLATES_INTRO = 'The letters your organisation sends with an offer. A template that is archived stays usable by the offers already using it.'
export const TEMPLATES_EMPTY = 'No templates yet. Offers use the standard letter until you add one.'

/** "3 offers", "1 offer", "No offers yet". */
export function usedInWords(count: number): string {
  if (count <= 0) return 'No offers yet'
  return count === 1 ? '1 offer' : `${count} offers`
}

const headCell = 'h-9 px-4 text-xs font-semibold normal-case tracking-normal text-muted-foreground'

export function OfferTemplatesPanel() {
  const list = useOfferTemplates()
  const { user } = useAuth()
  // The same people the server lets write (administrator, HR manager, HR executive): an auditor or an executive is not offered what would only be refused.
  const canWrite = isHrAdmin(user?.role)
  const [target, setTarget] = React.useState<EditorTarget | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  // The sheet is opened from state, so Radix has no trigger to give focus back to: the button that opened it is remembered here.
  const sheetFocus = useReturnFocus()

  const rows = list.data
  const open = (next: EditorTarget, opener?: Element | null) => {
    setNotice(null)
    sheetFocus.remember(opener)
    setTarget(next)
  }

  let body: React.ReactNode
  if (rows === undefined && list.failure) {
    const refused = list.failure.kind === 'refused'
    body = (
      <div role="alert" className="flex flex-col items-start gap-3 px-4 py-6">
        <p className="text-sm font-semibold text-foreground">{refused ? accessDeniedText('offer letter templates') : 'The letter templates could not be loaded.'}</p>
        {!refused && <p className="text-sm text-muted-foreground">{list.failure.message}</p>}
        <Button variant="outline" size="sm" onClick={list.retry}>
          Retry
        </Button>
      </div>
    )
  } else if (rows === undefined) {
    body = (
      <div aria-busy="true" className="flex flex-col gap-2 px-4 py-4">
        <span className="sr-only">Loading the letter templates…</span>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-10 w-full" />
        ))}
      </div>
    )
  } else if (rows.length === 0) {
    body = <p className="px-4 py-12 text-center text-sm text-muted-foreground">{TEMPLATES_EMPTY}</p>
  } else {
    body = (
      <div className="overflow-x-auto">
        <Table aria-label="Offer letter templates">
          <TableHeader>
            <TableRow className="bg-surface hover:bg-surface">
              <TableHead className={headCell}>Title</TableHead>
              <TableHead className={headCell}>Status</TableHead>
              <TableHead className={headCell}>Used in</TableHead>
              <TableHead className={headCell}>Last changed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TemplateRow key={row.id} row={row} onOpen={(opener) => open({ kind: 'edit', id: row.id }, opener)} />
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  return (
    <div className="flex max-w-[1400px] flex-col gap-4">
      <Card className="overflow-hidden border-border/60 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col">
            <h2 className="text-base font-semibold text-foreground">Offer letter templates</h2>
            <p className="text-sm text-muted-foreground">{TEMPLATES_INTRO}</p>
          </div>
          {canWrite && <Button onClick={(event) => open({ kind: 'new' }, event.currentTarget)}>New template</Button>}
        </div>

        {notice && (
          <p role="status" className="border-b border-border px-4 py-2 text-sm text-foreground">
            {notice}
          </p>
        )}

        {rows !== undefined && list.failure && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <span>The list could not be refreshed. {list.failure.message}</span>
            <Button variant="outline" size="sm" onClick={list.retry}>
              Retry
            </Button>
          </div>
        )}

        {body}
      </Card>

      {target && (
        <OfferTemplateEditor
          key={target.kind === 'new' ? 'new' : `edit-${target.id}`}
          target={target}
          canWrite={canWrite}
          onClose={() => setTarget(null)}
          onCloseAutoFocus={sheetFocus.onCloseAutoFocus}
          onChanged={(message) => {
            setNotice(message)
            list.retry()
          }}
        />
      )}
    </div>
  )
}

function TemplateRow({ row, onOpen }: { row: OfferTemplateRow; onOpen: (opener: Element) => void }) {
  const archived = row.status === 'archived'
  return (
    <TableRow className="border-b-border/40">
      <TableCell className="py-3">
        <div className="flex min-w-0 flex-col items-start">
          <button
            type="button"
            onClick={(event) => onOpen(event.currentTarget)}
            className="min-h-6 rounded-sm text-left text-sm font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {row.title}
          </button>
          {row.created_by_name && <span className="text-xs text-muted-foreground">Created by {row.created_by_name}</span>}
        </div>
      </TableCell>
      <TableCell className="py-3">
        <StatusBadge variant={archived ? 'inactive' : 'active'}>{archived ? 'Archived' : 'Active'}</StatusBadge>
      </TableCell>
      <TableCell className="py-3 text-sm text-foreground">{usedInWords(row.used_by_offers)}</TableCell>
      <TableCell className="py-3 text-sm text-foreground">{formatDay(row.updated_at) ?? '—'}</TableCell>
    </TableRow>
  )
}
