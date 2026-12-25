'use client'

/**
 * Who of a company's people may sign in to the Customer Portal: invite one or all, copy the link or e-mail it (only when e-mail is allowed and the portal has
 * an address), let each see billing and tickets, and take access away. Changing anything needs the right to edit contacts.
 */

import { useCallback, useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { StatusBadge } from '@/components/ui/status-badge'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useConfirm } from '@/components/shared/scaffolds'
import { ACCESS_STATUS, errorMessage, isForbidden, shownDay, shownMoment } from '@/lib/customer-products/format'
import { portalAccessService } from '@/services/crm/customer-products'
import type { LaravelContext } from '@/lib/laravel-context'
import type { PortalAccessOverview, PortalContact } from '@/types/customer-products'
import { PortalLinkDialog, portalLink, type PortalLinks } from './portal-link-dialog'
import { Chip, ListSkeleton, NoRight, Notice, type NoticeValue } from './states'

type Loaded =
  | { phase: 'loading' }
  | { phase: 'ready'; overview: PortalAccessOverview }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

export function PortalAccessPanel({ context, organizationId, canEdit }: { context: LaravelContext; organizationId: string; canEdit: boolean }) {
  const [state, setState] = useState<Loaded>({ phase: 'loading' })
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [links, setLinks] = useState<PortalLinks | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const { confirm, confirmDialog } = useConfirm()

  const fetchOverview = useCallback(() => portalAccessService.overview(context, organizationId)
    .then((response) => setState({ phase: 'ready', overview: response.data }))
    .catch((error: unknown) => setState(isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, 'Portal access could not be loaded.') })),
  [context, organizationId])

  useEffect(() => { queueMicrotask(() => { void fetchOverview() }) }, [fetchOverview])

  if (state.phase === 'loading') return <ListSkeleton label="Loading portal access" />
  if (state.phase === 'forbidden') return <NoRight title="You cannot see portal access" body="Your role does not include View on Contacts. Ask an administrator to give it in Role & Permissions." />
  if (state.phase === 'error') return <ErrorState title="Portal access not loaded" description={state.message} retry={() => { setState({ phase: 'loading' }); void fetchOverview() }} />

  const { contacts, emailAllowed, portalUrlConfigured } = state.overview
  const canMail = emailAllowed && portalUrlConfigured
  const active = contacts.filter((contact) => contact.account?.status === 'active').length

  const invite = async (contact: PortalContact, send: 'link' | 'email') => {
    setBusy(contact.contactId)
    setNotice(null)
    try {
      const response = await portalAccessService.invite(context, contact.contactId, send)
      const made = response.data
      if (send === 'email' && made.emailed) {
        setNotice({ tone: 'success', text: response.message })
      } else {
        setLinks({
          title: made.kind === 'reset' ? 'Password link' : 'Invitation link',
          description: response.message,
          expiresAt: made.expiresAt,
          rows: [{ id: contact.contactId, name: contact.name, link: portalLink(made.activationUrl, made.activationPath), note: null }],
        })
      }
      await fetchOverview()
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, 'The invitation could not be made.') })
    } finally {
      setBusy(null)
    }
  }

  // Making a new link ends the one before it, so someone still waiting to use theirs is a reason to ask first.
  const waiting = contacts.some((contact) => contact.account?.status === 'invited')

  const inviteAll = async (send: 'link' | 'email') => {
    const agreed = send === 'email'
      ? await confirm({
        title: 'E-mail invitations to everyone?',
        description: `Each person who cannot sign in yet gets an invitation by e-mail. People who opted out of e-mail are not mailed.${waiting ? ' Links made earlier stop working.' : ''}`,
        confirmLabel: 'E-mail invitations',
        tone: 'default',
      })
      : !waiting || await confirm({
        title: 'Make new links for everyone?',
        description: 'Everyone who cannot sign in yet gets a new link. Links made or e-mailed earlier stop working.',
        confirmLabel: 'Make new links',
        tone: 'default',
      })
    if (!agreed) return
    setBusy('all')
    setNotice(null)
    try {
      const response = await portalAccessService.inviteAll(context, organizationId, send)
      const results = response.data.results
      const mailed = results.filter((result) => result.emailed).length
      setLinks({
        title: 'Invitations',
        description: send === 'email'
          ? `${mailed} of ${results.length} invitations were e-mailed. Copy the others to the people they are for.`
          : 'Copy each link to the person it is for. A link stops working when a new one is made.',
        rows: results.map((result) => ({
          id: result.contactId,
          name: result.name,
          link: result.emailed ? null : portalLink(result.activationUrl, result.activationPath),
          note: result.emailed ? 'E-mailed.' : result.reason,
        })),
      })
      await fetchOverview()
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, 'The invitations could not be made.') })
    } finally {
      setBusy(null)
    }
  }

  const permit = async (contact: PortalContact, changes: { permBilling?: boolean; permTickets?: boolean }) => {
    setBusy(contact.contactId)
    try {
      const response = await portalAccessService.permissions(context, contact.contactId, changes)
      setState((current) => (current.phase === 'ready'
        ? { phase: 'ready', overview: { ...current.overview, contacts: current.overview.contacts.map((row) => (row.contactId === contact.contactId ? { ...row, account: response.data } : row)) } }
        : current))
      setNotice({ tone: 'success', text: response.message || 'Portal permissions saved.' })
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, 'The permission could not be saved.') })
    } finally {
      setBusy(null)
    }
  }

  const revoke = async (contact: PortalContact) => {
    const agreed = await confirm({
      title: `Remove portal access for ${contact.name}?`,
      description: 'They are signed out at once and can no longer sign in. Inviting them again gives access back.',
      confirmLabel: 'Remove access',
    })
    if (!agreed) return
    setBusy(contact.contactId)
    try {
      const response = await portalAccessService.revoke(context, contact.contactId)
      setNotice({ tone: 'success', text: response.message || 'Portal access removed.' })
      await fetchOverview()
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, 'Access could not be removed.') })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3" data-portal-access>
      <Notice notice={notice} />
      {!emailAllowed && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">E-mail is switched off for your organisation, so copy each link and send it yourself.</p>}
      {emailAllowed && !portalUrlConfigured && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">The portal has no web address set yet, so invitations cannot be e-mailed. Copy each link and send it yourself.</p>}

      {contacts.length === 0 ? (
        <EmptyState icon={<Users className="size-8" aria-hidden="true" />} title="No people yet" description="Add a person to this organisation, then invite them to the portal." />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{active} of {contacts.length} can sign in.</p>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void inviteAll('link')}>Make links for everyone</Button>
                {canMail && <Button size="sm" disabled={busy !== null} onClick={() => void inviteAll('email')}>E-mail everyone</Button>}
              </div>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Portal access</TableHead>
                  <TableHead>Last sign-in</TableHead>
                  <TableHead>Billing</TableHead>
                  <TableHead>Tickets</TableHead>
                  {canEdit && <TableHead><span className="sr-only">Actions</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((contact) => {
                  const account = contact.account
                  const signsIn = account?.status === 'active'
                  const linkLabel = signsIn ? 'Password link' : account?.status === 'invited' ? 'New link' : 'Invite link'
                  const working = busy !== null
                  return (
                    <TableRow key={contact.contactId} data-portal-contact={contact.contactId}>
                      <TableCell className="min-w-52 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{contact.name}</span>
                          {contact.isPrimary && <Chip>Primary</Chip>}
                        </div>
                        <p className="break-all text-xs text-muted-foreground">{contact.email || contact.mobile || 'No e-mail or mobile'}</p>
                        {!contact.canInvite && contact.blockedReason && <p className="mt-1 text-xs font-medium text-foreground">{contact.blockedReason}</p>}
                      </TableCell>
                      <TableCell className="min-w-40 align-top">
                        {account ? (
                          <div className="space-y-1">
                            <StatusBadge size="sm" variant={ACCESS_STATUS[account.status]?.variant ?? 'inactive'}>{ACCESS_STATUS[account.status]?.label ?? account.status}</StatusBadge>
                            {account.reason && <p className="text-xs text-muted-foreground">{account.reason}</p>}
                            {account.status === 'invited' && account.invitedAt && <p className="text-xs text-muted-foreground">Invited {shownDay(account.invitedAt)}</p>}
                          </div>
                        ) : <span className="text-sm text-muted-foreground">Not invited</span>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap align-top text-sm text-muted-foreground">{shownMoment(account?.lastLoginAt)}</TableCell>
                      <TableCell className="align-top">
                        {account && account.status !== 'revoked'
                          ? <Switch size="sm" aria-label={`${contact.name} sees quotes and invoices`} checked={account.permBilling} disabled={!canEdit || working} onChange={(event) => void permit(contact, { permBilling: event.target.checked })} />
                          : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="align-top">
                        {account && account.status !== 'revoked'
                          ? <Switch size="sm" aria-label={`${contact.name} sees support tickets`} checked={account.permTickets} disabled={!canEdit || working} onChange={(event) => void permit(contact, { permTickets: event.target.checked })} />
                          : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="align-top">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {contact.canInvite && (
                              <>
                                <Button size="sm" variant="outline" disabled={working} aria-label={`${linkLabel} for ${contact.name}`} onClick={() => void invite(contact, 'link')}>
                                  {linkLabel}
                                </Button>
                                {canMail && contact.email && (
                                  <Button size="sm" variant="outline" disabled={working} aria-label={`E-mail ${signsIn ? 'a password link' : 'an invitation'} to ${contact.name}`} onClick={() => void invite(contact, 'email')}>E-mail</Button>
                                )}
                              </>
                            )}
                            {account && account.status !== 'revoked' && (
                              <Button size="sm" variant="ghost" disabled={working} aria-label={`Remove portal access for ${contact.name}`} onClick={() => void revoke(contact)}>Remove access</Button>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      <PortalLinkDialog links={links} onClose={() => setLinks(null)} />
      {confirmDialog}
    </div>
  )
}
