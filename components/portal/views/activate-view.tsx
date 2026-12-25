'use client'

import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { portalRequest, PortalError } from '@/lib/portal/client'
import { flag } from '@/lib/portal/format'
import type { Activation, SignInAnswer } from '@/lib/portal/types'
import { checkNewPassword, type FieldErrors } from '@/lib/portal/validation'
import { PortalButton } from '../ui/controls'
import { Field, FormError, focusField } from '../ui/field'
import { ErrorBlock, LoadingBlock } from '../ui/states'
import { PasswordInput } from './password-input'

const DEAD_LINK = [401, 404, 410, 422]

function LinkNotWorking({ supplier }: { supplier?: string | null }) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">This link does not work</h1>
      <p>A link can be used once and stops working after a while. A newer link also replaces an older one.</p>
      <p className="text-muted-foreground">
        Ask {supplier || 'your supplier'} to send you a new link. If you already have a password, just sign in.
      </p>
      <PortalButton asChild>
        <Link href="/portal/login">Go to sign in</Link>
      </PortalButton>
    </>
  )
}

export function ActivateView({ token }: { token: string }) {
  const link = useQuery({
    queryKey: ['portal', 'activation', token],
    queryFn: ({ signal }) => portalRequest<Activation>(`auth/activation?token=${encodeURIComponent(token)}`, { signal, anonymous: true }),
    enabled: !!token,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  if (!token) return <LinkNotWorking />
  if (!link.data) {
    if (!link.isError) return <LoadingBlock label="Checking your link…" rows={2} />
    if (link.error instanceof PortalError && DEAD_LINK.includes(link.error.status)) return <LinkNotWorking />
    return <ErrorBlock error={link.error} onRetry={() => link.refetch()} />
  }
  if (!flag(link.data.valid)) return <LinkNotWorking supplier={link.data.supplierName} />

  return <SetPassword token={token} activation={link.data} />
}

function SetPassword({ token, activation }: { token: string; activation: Activation }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)
  const [dead, setDead] = useState(false)

  const supplier = activation.supplierName || 'your supplier'
  const reset = activation.kind === 'reset'

  if (dead) return <LinkNotWorking supplier={activation.supplierName} />

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = checkNewPassword(password, confirm)
    setErrors(found)
    if (found.password || found.confirm) {
      document.getElementById(found.password ? 'new-password' : 'confirm-password')?.focus()
      return
    }
    setBusy(true)
    try {
      const answer = await portalRequest<SignInAnswer>('auth/activate', { method: 'POST', body: { token, password }, anonymous: true })
      // Signed in: open Home. Otherwise the password is saved and signing in is the next step.
      window.location.replace(answer?.me || answer?.expiresAt ? '/portal' : '/portal/login?reason=password-changed')
    } catch (error) {
      setBusy(false)
      if (error instanceof PortalError && [401, 404, 410].includes(error.status)) return setDead(true)
      if (error instanceof PortalError && error.status === 422) {
        // "This link is not valid or has expired." Anything else refused here is about the password chosen.
        if (/\blink\b/i.test(error.detail)) return setDead(true)
        setErrors({ password: error.detail || error.message })
        focusField('new-password')
        return
      }
      setErrors({ form: error instanceof PortalError ? error.message : 'That did not work. Please try again.' })
    }
  }

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">
        {reset ? 'Choose a new password' : activation.firstName ? `Welcome, ${activation.firstName}` : 'Welcome'}
      </h1>
      <p className="text-muted-foreground">
        {reset
          ? `This is for your account with ${supplier}.`
          : `${supplier} has set up a portal account for you. Choose a password to finish.`}
      </p>
      {activation.loginHint && (
        <p className="rounded-2xl border border-border bg-card p-4">
          You will sign in with <strong className="[overflow-wrap:anywhere]">{activation.loginHint}</strong>
        </p>
      )}
      <form method="post" noValidate onSubmit={submit} className="space-y-4">
        <FormError>{errors.form}</FormError>
        <Field
          id="new-password"
          label="New password"
          hint="At least 8 characters. A few unrelated words work well. Do not use your name or mobile number."
          error={errors.password}
        >
          {(control) => (
            <PasswordInput {...control} name="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          )}
        </Field>
        <Field id="confirm-password" label="Type it again" error={errors.confirm}>
          {(control) => (
            <PasswordInput {...control} name="confirm" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
          )}
        </Field>
        <PortalButton type="submit" className="w-full" busy={busy}>
          {busy ? 'Saving…' : 'Set password and sign in'}
        </PortalButton>
      </form>
    </>
  )
}
