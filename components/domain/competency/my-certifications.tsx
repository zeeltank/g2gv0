'use client'

import React, { useMemo, useState } from 'react'
import {
  BadgeCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { StatusBadge } from '@/components/ui/status-badge'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { MyCourseCertificates } from './my-course-certificates'
import { CredentialCertificateAction, MyCredentialActions, MyCredentialAttachDialog, MyCredentialDialog, MyCredentialStatus } from './my-credential-parts'
import { isInsideWindow, withinWindowHint } from '@/lib/competency/expiry-window'
import { canChange, waitingCount } from '@/lib/competency/my-credentials'
import { useCredentialCompetencies, useMyCertifications } from '@/hooks/use-my-certifications'
import { useCredentialCertificate } from '@/hooks/use-credential-certificate'
import { myCertificationsService, type MyCertificationItem, type MyComplianceKey, type MyCredentialPayload } from '@/services/competency/my-certifications'

/**
 * MY CERTIFICATIONS — the employee's own credentials, read-only.
 *
 * ── WHY THIS IS A SCREEN AND NOT A TAB ON cm-certifications ─────────────────
 *
 * That screen already has a "My Certifications" tab, and a tab cannot express
 * ownership: its filter is a user_id sent from the browser over an endpoint
 * that answers for whatever id it is handed, and the screen around it can
 * create, edit, verify, revoke and delete anyone's records. Granting an
 * employee the module so they could see their own certificate also granted them
 * edit on a colleague's; withholding it left them unable to see their own.
 *
 * This screen calls one endpoint that takes no subject parameter, so there is
 * nothing on this page that can be pointed at a colleague.
 *
 * ── WHY IT IS A CARD LIST AND NOT THE ADMIN TABLE ───────────────────────────
 *
 * An employee holds a handful of credentials, not hundreds. A sortable,
 * paginated, twelve-filter table over four rows is the admin screen's shape,
 * and reusing it here would have meant reusing its controls too. What an
 * employee needs is "is anything about to expire, and where is my certificate"
 * — so expiry leads, and the download sits on the row.
 *
 * ── WHY THE TILES FILTER CLIENT-SIDE ────────────────────────────────────────
 *
 * The tiles are derived from the rows already on screen, so they can never
 * offer a state the data does not contain, and clicking one cannot produce an
 * empty table that reads as "none found" when it means "impossible choice".
 * That is the failure this module has elsewhere — a literal option list over
 * live data — and the cheapest way not to repeat it is to have no literal list.
 */

/**
 * Compliance key -> how the row is presented. Server decides the key.
 *
 * The state is carried by the words and a small dot, not by a coloured square or coloured text (the audit measured those at 2 to 3 against a 4.5 target): `dot` is the token of the
 * state's colour and `icon` sits in a neutral square on the card.
 */
const COMPLIANCE_PRESENTATION: Record<
  MyComplianceKey,
  { label: string; dot: string; icon: React.ReactNode; badge: string }
> = {
  compliant: {
    label: 'Compliant',
    dot: 'bg-success',
    icon: <CheckCircle2 className="w-5 h-5" />,
    badge: 'active',
  },
  expiring: {
    label: 'Expiring soon',
    dot: 'bg-warning',
    icon: <Clock className="w-5 h-5" />,
    badge: 'pending',
  },
  non_compliant: {
    label: 'Needs attention',
    dot: 'bg-destructive',
    icon: <AlertCircle className="w-5 h-5" />,
    badge: 'inactive',
  },
}

/**
 * One figure of the page. A tile that filters the list is a real button (it is reached with the keyboard and says whether it is pressed); one that does not is a plain card.
 */
export function SummaryTile({
  dot,
  label,
  value,
  hint,
  loading,
  onClick,
  active,
}: {
  dot: string
  label: string
  value: number | null
  hint: string
  loading: boolean
  onClick?: () => void
  active?: boolean
}) {
  const card = (
    <Card
      className={`h-full shadow-sm transition-colors ${onClick ? 'hover:border-primary/40' : ''} ${
        active ? 'border-primary/50 ring-1 ring-primary/20' : ''
      }`}
    >
      <CardContent className="p-5 flex flex-col justify-between h-full">
        <div>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className={`size-1.5 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
            {label}
          </p>
          {loading ? (
            <Skeleton className="h-8 w-16 mt-1" />
          ) : (
            <p className="text-2xl font-semibold tabular-nums text-foreground mt-1">{value === null ? '\u2014' : value}</p>
          )}
          <p className="text-xs text-muted-foreground mt-1">{hint}</p>
        </div>
      </CardContent>
    </Card>
  )

  if (!onClick) return card

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active ?? false}
      className="block h-full w-full rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {card}
    </button>
  )
}

/**
 * The expiry line, which is the reason most people open this page.
 *
 * `days_to_expiry` null and 0 mean different things and are never conflated:
 * null is "does not expire", 0 is "expires today".
 */
export function ExpiryLine({ item, windowDays }: { item: MyCertificationItem; windowDays: number }) {
  if (!item.expiry_date) {
    return <span className="text-muted-foreground">Does not expire</span>
  }

  const days = item.days_to_expiry
  const label = item.expiry_date_label ?? item.expiry_date

  if (days === null) {
    return <span className="text-foreground">{label}</span>
  }
  if (days < 0) {
    return (
      <span className="text-destructive font-medium">
        {label} · expired {Math.abs(days)} {Math.abs(days) === 1 ? 'day' : 'days'} ago
      </span>
    )
  }
  if (days === 0) {
    return <span className="text-destructive font-medium">{label} · expires today</span>
  }

  // Inside the server's "expiring soon" window (QF14: one window, 90 days, not a number typed here) the line is set in the foreground colour, bold, with a warning dot: amber text did not reach contrast.
  const soon = isInsideWindow(days, windowDays)

  return (
    <span className={soon ? 'inline-flex items-center gap-1.5 font-medium text-foreground' : 'text-foreground'} data-expiring={soon ? 'soon' : undefined}>
      {soon && <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
      {label} · {days} {days === 1 ? 'day' : 'days'} left
    </span>
  )
}

function DocumentButton({ doc }: { doc: MyCertificationItem['documents'][number] }) {
  const name = doc.file_name || doc.title || (doc.is_file ? 'Certificate' : 'Link')

  // A row can exist with nothing to open. Disabled beats linking to "null".
  if (!doc.url) {
    return (
      <Button variant="outline" size="sm" disabled title="This attachment has no file or link recorded">
        <FileText className="w-4 h-4 mr-1.5" />
        {name}
      </Button>
    )
  }

  return (
    <Button variant="outline" size="sm" asChild>
      <a
        href={doc.url}
        target="_blank"
        rel="noopener noreferrer"
        /*
         * `download` only takes effect same-origin; these files are served from
         * Spaces, so the browser opens them in a new tab instead. Labelling the
         * control Download and having it open a viewer is honest — the file is
         * reachable either way — and the icon distinguishes a stored file from
         * an external link.
         */
        download={doc.is_file ? name : undefined}
      >
        {doc.is_file ? <Download className="w-4 h-4 mr-1.5" /> : <ExternalLink className="w-4 h-4 mr-1.5" />}
        {name}
      </a>
    </Button>
  )
}

function CertificationCard({
  item,
  windowDays,
  certificate,
  onEdit,
  onWithdraw,
  onAttach,
}: {
  item: MyCertificationItem
  windowDays: number
  certificate: ReturnType<typeof useCredentialCertificate>
  onEdit: (item: MyCertificationItem) => void
  onWithdraw: (item: MyCertificationItem) => void
  onAttach: (item: MyCertificationItem) => void
}) {
  const presentation = COMPLIANCE_PRESENTATION[item.compliance_key] ?? COMPLIANCE_PRESENTATION.compliant

  // PL4a: the verification state is no longer a bare word in the list of facts - it is the chip and the sentence below (waiting for HR / verified / rejected with the reason).
  const facts: Array<{ label: string; value: React.ReactNode }> = [
    { label: 'Issued by', value: item.issuing_body || '\u2014' },
    { label: 'Type', value: item.certification_type || '\u2014' },
    { label: 'Credential ID', value: item.credential_id || '\u2014' },
    { label: 'Issued on', value: item.issued_date_label ?? '\u2014' },
    { label: 'Expires', value: <ExpiryLine item={item} windowDays={windowDays} /> },
    { label: 'With HR', value: <MyCredentialStatus item={item} /> },
  ]

  return (
    <Card className="shadow-sm" data-testid="my-credential">
      <CardContent className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-muted text-muted-foreground">
              {presentation.icon}
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-foreground break-words">{item.name || 'Untitled certification'}</h3>
              {/* The reason, in the server's words, so it matches what HR sees. */}
              <p className="text-xs text-muted-foreground mt-0.5">{item.compliance_reason}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StatusBadge status={presentation.badge} label={presentation.label} />
            {/* One pill, not three: the record's own status is added only when it says something the compliance pill does not ("Active" is the ordinary case). */}
            {item.status_label && item.status !== 'valid' ? <StatusBadge status={item.status ?? ''} label={item.status_label} /> : null}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 mt-4 text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">{fact.label}</dt>
              <dd className="text-foreground break-words mt-0.5">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {item.notes ? (
          <p className="text-sm text-muted-foreground mt-4 whitespace-pre-line border-t border-border pt-3">
            {item.notes}
          </p>
        ) : null}

        <div className="mt-4 border-t border-border pt-3">
          {item.documents.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {canChange(item)
                ? 'No certificate file attached yet. Attach the file so HR can verify it faster.'
                : 'No certificate file attached. HR records the document against this credential.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {item.documents.map((doc) => (
                <DocumentButton key={doc.id} doc={doc} />
              ))}
            </div>
          )}
        </div>

        {/* PL4c: the certificate PDF, once HR has verified the credential (the control renders nothing before that, or when the server has no such endpoint). */}
        <CredentialCertificateAction
          item={item}
          busy={certificate.busyId === item.id}
          unavailable={certificate.unavailable}
          failure={certificate.failure}
          onDownload={certificate.download}
        />

        {/* Only while the credential is the person's own and HR has not decided on it (MyCredentialActions renders nothing otherwise). */}
        <MyCredentialActions item={item} onEdit={onEdit} onAttach={onAttach} onWithdraw={onWithdraw} />
      </CardContent>
    </Card>
  )
}

export function MyCertifications() {
  const { loading, error, items, summary, truncated, windowDays, reload, saving, submit, save, withdraw, attach } = useMyCertifications()

  /* PL4a: the person adds, changes, withdraws and attaches to their own credentials. `editing` is the one being changed (null = adding). */
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MyCertificationItem | null>(null)
  const [attaching, setAttaching] = useState<MyCertificationItem | null>(null)
  const [withdrawing, setWithdrawing] = useState<MyCertificationItem | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null)
  const competencies = useCredentialCompetencies(formOpen)
  const waiting = waitingCount(items)
  // PL4c: the certificate of a verified credential, downloaded as a file with the header (never a token in an address).
  const certificate = useCredentialCertificate(myCertificationsService.downloadCertificate)

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const openEdit = (item: MyCertificationItem) => {
    setEditing(item)
    setFormOpen(true)
  }

  /**
   * Which compliance group the tiles have narrowed to, or null for all.
   *
   * Client-side over the rows already loaded. An employee has a handful of
   * credentials, so a round trip per tile would be slower and would let the
   * tiles and the list disagree while one was in flight.
   */
  const [focus, setFocus] = useState<MyComplianceKey | null>(null)

  const visible = useMemo(
    () => (focus ? items.filter((item) => item.compliance_key === focus) : items),
    [items, focus],
  )

  const toggle = (key: MyComplianceKey) => setFocus((current) => (current === key ? null : key))

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <BadgeCheck className="w-6 h-6 text-primary" />
            My certifications
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Your professional credentials, added by you or recorded by HR, and the certificates you earned by completing courses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={openAdd}>
            <Plus className="w-4 h-4 mr-2" />
            Add a credential
          </Button>
          <Button variant="outline" onClick={reload} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {notice ? (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
            notice.ok ? 'border-success/40 bg-success/5 text-foreground' : 'border-destructive/40 bg-destructive/5 text-foreground'
          }`}
        >
          <span>{notice.message}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      <div>
        <h2 className="text-lg font-semibold text-foreground">Professional credentials</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Who issued it, its number and, where it applies, a valid-until date. HR verifies each one
          {waiting > 0 ? `; ${waiting} ${waiting === 1 ? 'is' : 'are'} waiting for HR now.` : '.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryTile
          dot={COMPLIANCE_PRESENTATION.compliant.dot}
          label="Compliant"
          value={summary?.compliant ?? null}
          hint="Valid and in date"
          loading={loading}
          active={focus === 'compliant'}
          onClick={() => toggle('compliant')}
        />
        <SummaryTile
          dot={COMPLIANCE_PRESENTATION.expiring.dot}
          label="Expiring soon"
          value={summary?.expiring ?? null}
          hint={withinWindowHint(windowDays)}
          loading={loading}
          active={focus === 'expiring'}
          onClick={() => toggle('expiring')}
        />
        <SummaryTile
          dot={COMPLIANCE_PRESENTATION.non_compliant.dot}
          label="Needs attention"
          value={summary?.non_compliant ?? null}
          hint="Expired or revoked"
          loading={loading}
          active={focus === 'non_compliant'}
          onClick={() => toggle('non_compliant')}
        />
      </div>

      {truncated ? (
        <p className="text-xs text-muted-foreground">
          Showing the first 200 credentials. Contact HR if you expect to see more.
        </p>
      ) : null}

      {error ? (
        <ErrorState
          title="Could not load your certifications"
          description={error}
          retry={reload}
        />
      ) : loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-44 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="w-10 h-10" />}
          title="No professional credentials yet"
          description="Add a credential you hold and HR will verify it, or wait for HR to record one against your name. Certificates you earn by completing a course are listed below."
          action={
            <Button onClick={openAdd}>
              <Plus className="w-4 h-4 mr-2" />
              Add a credential
            </Button>
          }
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="w-10 h-10" />}
          title={`Nothing in "${COMPLIANCE_PRESENTATION[focus as MyComplianceKey]?.label ?? 'that group'}"`}
          description="Select the tile again to see all of your certifications."
          action={
            <Button variant="outline" onClick={() => setFocus(null)}>
              Show all
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {visible.map((item) => (
            <CertificationCard
              key={item.id}
              item={item}
              windowDays={windowDays}
              certificate={certificate}
              onEdit={openEdit}
              onAttach={setAttaching}
              onWithdraw={setWithdrawing}
            />
          ))}
        </div>
      )}

      {/* QF15: the certificates the LMS issues on completing a course, with the PDF - they never appeared on this page. */}
      <MyCourseCertificates />

      <MyCredentialDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={editing}
        competencies={competencies}
        saving={saving}
        onSubmit={async (payload, attachment) => {
          const result = editing ? await save(editing.id, payload, attachment) : await submit(payload as MyCredentialPayload, attachment)
          if (result.ok) setNotice(result) // a refusal is shown inside the dialog, which stays open
          return result
        }}
      />
      <MyCredentialAttachDialog
        open={attaching !== null}
        onOpenChange={(open) => {
          if (!open) setAttaching(null)
        }}
        name={attaching?.name ?? 'this credential'}
        saving={saving}
        onSubmit={async (attachment) => {
          const result = attaching ? await attach(attaching.id, attachment) : { ok: false, message: 'Choose a credential first.' }
          if (result.ok) setNotice(result) // a refusal is shown inside the dialog, which stays open
          return result
        }}
      />
      <ConfirmDialog
        open={withdrawing !== null}
        onOpenChange={(open) => {
          if (!open) setWithdrawing(null)
        }}
        title="Withdraw this credential?"
        description={`${withdrawing?.name ?? 'This credential'} and any file attached to it will be removed from your list. HR has not verified it yet, so nothing else is affected. You can add it again later.`}
        confirmLabel="Withdraw"
        busy={saving}
        onConfirm={async () => {
          if (!withdrawing) return
          const result = await withdraw(withdrawing.id)
          setNotice(result)
          setWithdrawing(null)
        }}
      />
    </div>
  )
}

export default MyCertifications
