'use client'

import { LogOut } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { portalRequest, PortalError } from '@/lib/portal/client'
import { clearAllDrafts } from '@/lib/portal/drafts'
import { loginHref } from '@/lib/portal/paths'
import { useMe } from '@/lib/portal/queries'
import type { Me } from '@/lib/portal/types'
import { checkNewPassword, type FieldErrors } from '@/lib/portal/validation'
import { cn } from '@/lib/utils'
import { PortalButton } from '../ui/controls'
import { Field, FormError, focusField } from '../ui/field'
import { PageHeader, Section, SURFACE } from '../ui/page'
import { ErrorBlock, LoadingBlock } from '../ui/states'
import { PasswordInput } from './password-input'

export function AccountView() {
  const me = useMe()
  const [leaving, setLeaving] = useState(false)
  const [signOutProblem, setSignOutProblem] = useState<string | null>(null)

  async function signOut() {
    setLeaving(true)
    setSignOutProblem(null)
    try {
      await portalRequest('auth/logout', { method: 'POST', body: {}, anonymous: true })
    } catch (error) {
      // Nothing reached the server, so the sign-in is still on this phone. Say so rather than pretend.
      if (error instanceof PortalError && error.status === 0) {
        setSignOutProblem('You are offline, so you are still signed in. Connect and try again.')
        setLeaving(false)
        return
      }
    }
    clearAllDrafts()
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops the cached data of whoever signed out
    window.location.assign(loginHref(undefined, 'signed-out'))
  }

  return (
    <>
      <PageHeader title="Your account" />
      {!me.data ? (
        me.isError ? (
          <ErrorBlock error={me.error} onRetry={() => me.refetch()} />
        ) : (
          <LoadingBlock label="Loading your account…" />
        )
      ) : (
        <>
          <Details me={me.data} />
          <Section title="Change your password">
            <PasswordForm username={me.data.contact.email ?? me.data.contact.mobile ?? ''} />
          </Section>
        </>
      )}
      <Section title="Sign out">
        <p className="text-muted-foreground">Sign out if other people use this phone or computer.</p>
        <FormError>{signOutProblem}</FormError>
        <PortalButton variant="outline" onClick={signOut} busy={leaving}>
          {!leaving && <LogOut aria-hidden="true" />}
          {leaving ? 'Signing out…' : 'Sign out'}
        </PortalButton>
      </Section>
    </>
  )
}

function Details({ me }: { me: Me }) {
  const rows: [string, string | null][] = [
    ['Name', me.contact.name],
    ['Email', me.contact.email],
    ['Mobile', me.contact.mobile],
    ['Organisation', me.organization.name],
    ['Supplier', me.supplier.name],
  ]
  return (
    <div className={cn(SURFACE, 'p-4')}>
      <dl className="space-y-3">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
      </dl>
      <p className="mt-4 text-sm text-muted-foreground">To change these details, ask {me.supplier.name}.</p>
    </div>
  )
}

function PasswordForm({ username }: { username: string }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = checkNewPassword(password, confirm)
    if (!current) found.current = 'Enter your current password.'
    setErrors(found)
    const first = found.current ? 'current-password' : found.password ? 'new-password' : found.confirm ? 'confirm-password' : null
    if (first) {
      document.getElementById(first)?.focus()
      return
    }

    setBusy(true)
    try {
      await portalRequest('auth/password', { method: 'POST', body: { currentPassword: current, newPassword: password } })
    } catch (error) {
      setBusy(false)
      if (error instanceof PortalError && error.status === 422) {
        // "Your current password is not correct." Anything else refused here is about the new one.
        const about = /current/i.test(error.detail) ? 'current' : 'password'
        setErrors({ [about]: error.detail || error.message })
        focusField(about === 'current' ? 'current-password' : 'new-password')
      } else {
        setErrors({ form: error instanceof PortalError ? error.message : 'Your password was not changed. Please try again.' })
      }
      return
    }

    // Changing a password signs the person out everywhere, here too.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the sign-in ended: drop its cached data
    window.location.assign(loginHref(undefined, 'password-changed'))
  }

  return (
    <form method="post" noValidate onSubmit={submit} className="space-y-4">
      {/* Tells a password manager which saved sign-in this password belongs to. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
      <Field id="current-password" label="Current password" error={errors.current}>
        {(control) => (
          <PasswordInput {...control} name="currentPassword" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} />
        )}
      </Field>
      <Field id="new-password" label="New password" hint="At least 8 characters. A few unrelated words work well." error={errors.password}>
        {(control) => (
          <PasswordInput {...control} name="newPassword" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        )}
      </Field>
      <Field id="confirm-password" label="Type the new password again" error={errors.confirm}>
        {(control) => (
          <PasswordInput {...control} name="confirmPassword" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
        )}
      </Field>
      <p className="text-sm text-muted-foreground">You will then be signed out everywhere and sign in with the new password.</p>
      <FormError>{errors.form}</FormError>
      <PortalButton type="submit" busy={busy}>
        {busy ? 'Saving…' : 'Change password'}
      </PortalButton>
    </form>
  )
}
