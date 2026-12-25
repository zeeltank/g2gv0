'use client'

import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { portalRequest, PortalError } from '@/lib/portal/client'
import { safeNextPath, type SignInReason } from '@/lib/portal/paths'
import type { LoginChoice, SignInAnswer } from '@/lib/portal/types'
import type { FieldErrors } from '@/lib/portal/validation'
import { cn } from '@/lib/utils'
import { FOCUS, PortalButton, PortalInput } from '../ui/controls'
import { Field, FormError } from '../ui/field'
import { Notice } from '../ui/states'
import { PasswordInput } from './password-input'

const REASONS: Record<SignInReason, string> = {
  ended: 'You have been signed out. Sign in again to carry on.',
  'signed-out': 'You are signed out.',
  'password-changed': 'Your password is changed. Sign in with the new one.',
}

const NO_MATCH = 'That email or mobile number and password do not match. Check both and try again.'

/* False on the server and until the page is interactive, so a press before then cannot send the form anywhere. */
const subscribe = () => () => {}
const useInteractive = () => useSyncExternalStore(subscribe, () => true, () => false)

type Step = 'sign-in' | 'choose' | 'forgot' | 'sent'

function problemText(error: unknown): string {
  if (!(error instanceof PortalError)) return 'Sign-in did not work. Please try again.'
  if (error.status === 401) return NO_MATCH
  if (error.status === 422) return error.detail || NO_MATCH
  return error.message
}

export function LoginView({ next, reason }: { next: string; reason: string }) {
  const [step, setStep] = useState<Step>('sign-in')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)
  const [choice, setChoice] = useState<{ token: string; choices: LoginChoice[] } | null>(null)
  const interactive = useInteractive()
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)

  // A new step announces itself by taking focus; the first view does not, so a phone keyboard stays down.
  useEffect(() => {
    if (moved.current) heading.current?.focus()
  }, [step])

  const go = (to: Step) => {
    moved.current = true
    setErrors({})
    setStep(to)
  }

  // A full page load, so the new session cookie is used from the first request.
  const enter = () => window.location.replace(safeNextPath(next))

  function accept(answer: SignInAnswer | undefined) {
    if (answer?.me || answer?.expiresAt) return enter()
    setErrors({ form: 'Sign-in did not complete. Please try again.' })
    setBusy(false)
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    const found: FieldErrors = {}
    if (!login.trim()) found.login = 'Enter your email or mobile number.'
    if (!password) found.password = 'Enter your password.'
    setErrors(found)
    if (found.login || found.password) {
      document.getElementById(found.login ? 'login' : 'password')?.focus()
      return
    }
    setBusy(true)
    try {
      const answer = await portalRequest<SignInAnswer>('auth/login', {
        method: 'POST',
        body: { login: login.trim(), password },
        anonymous: true,
      })
      if (answer?.chooseToken && answer.choices?.length) {
        setChoice({ token: answer.chooseToken, choices: answer.choices })
        setBusy(false)
        go('choose')
        return
      }
      accept(answer)
    } catch (error) {
      setErrors({ form: problemText(error) })
      setBusy(false)
    }
  }

  async function choose(key: string) {
    if (!choice) return
    setBusy(true)
    try {
      accept(await portalRequest<SignInAnswer>('auth/choose', { method: 'POST', body: { chooseToken: choice.token, key }, anonymous: true }))
    } catch (error) {
      setBusy(false)
      const expired = error instanceof PortalError && [401, 404, 410, 422].includes(error.status)
      if (expired) go('sign-in')
      setErrors({ form: expired ? 'That took too long. Please sign in again.' : problemText(error) })
    }
  }

  async function sendLink(event: FormEvent) {
    event.preventDefault()
    if (!login.trim()) {
      setErrors({ login: 'Enter your email or mobile number.' })
      document.getElementById('login')?.focus()
      return
    }
    setBusy(true)
    try {
      await portalRequest('auth/forgot', { method: 'POST', body: { login: login.trim() }, anonymous: true })
      go('sent')
    } catch (error) {
      setErrors({ form: error instanceof PortalError ? error.message : 'That did not work. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  const title = { 'sign-in': 'Sign in', choose: 'Which account?', forgot: 'Reset your password', sent: 'Check your email' }[step]

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">
        {title}
      </h1>

      {step === 'sign-in' && (
        <>
          <p className="text-muted-foreground">See how your setup is going, ask for help, and find your quotations and invoices.</p>
          {Object.prototype.hasOwnProperty.call(REASONS, reason) && !errors.form && (
            <Notice tone="info">{REASONS[reason as SignInReason]}</Notice>
          )}
          <form method="post" noValidate onSubmit={signIn} className="space-y-4">
            <FormError>{errors.form}</FormError>
            <Field id="login" label="Email or mobile number" error={errors.login}>
              {(control) => (
                <PortalInput
                  {...control}
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={login}
                  onChange={(event) => setLogin(event.target.value)}
                />
              )}
            </Field>
            <Field id="password" label="Password" error={errors.password}>
              {(control) => (
                <PasswordInput
                  {...control}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </Field>
            <PortalButton type="submit" className="w-full" busy={busy} disabled={!interactive}>
              {busy ? 'Signing in…' : 'Sign in'}
            </PortalButton>
          </form>
          <button type="button" onClick={() => go('forgot')} className={cn('min-h-11 rounded-lg font-medium text-primary underline underline-offset-4 hover:decoration-2', FOCUS)}>
            Forgot your password?
          </button>
          <p className="text-sm text-muted-foreground">
            Signing in for the first time? Open the link your supplier sent you to choose a password.
          </p>
        </>
      )}

      {step === 'choose' && choice && (
        <>
          <p className="text-muted-foreground">Your sign-in opens more than one account. Which one do you want?</p>
          <FormError>{errors.form}</FormError>
          <ul className="space-y-2">
            {choice.choices.map((option) => (
              <li key={option.key}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => choose(option.key)}
                  className={cn('flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left hover:border-primary disabled:opacity-60', FOCUS)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{option.supplierName}</span>
                    <span className="block text-sm text-muted-foreground">{option.organizationName}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          <PortalButton type="button" variant="outline" onClick={() => go('sign-in')}>
            Back to sign in
          </PortalButton>
        </>
      )}

      {step === 'forgot' && (
        <>
          <p className="text-muted-foreground">
            Enter the email or mobile number you sign in with. We will email you a link to choose a new password.
          </p>
          <form method="post" noValidate onSubmit={sendLink} className="space-y-4">
            <FormError>{errors.form}</FormError>
            <Field id="login" label="Email or mobile number" error={errors.login}>
              {(control) => (
                <PortalInput
                  {...control}
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={login}
                  onChange={(event) => setLogin(event.target.value)}
                />
              )}
            </Field>
            <div className="flex flex-wrap gap-2">
              <PortalButton type="submit" busy={busy}>
                {busy ? 'Sending…' : 'Send the link'}
              </PortalButton>
              <PortalButton type="button" variant="outline" onClick={() => go('sign-in')}>
                Back to sign in
              </PortalButton>
            </div>
          </form>
        </>
      )}

      {step === 'sent' && (
        <>
          <p>
            If there is an account for <strong className="[overflow-wrap:anywhere]">{login.trim()}</strong>, we have emailed it a link to
            choose a new password. The link works for 1 hour.
          </p>
          <p className="text-muted-foreground">
            No email? Look in your spam folder, or ask your supplier to send you a new link.
          </p>
          <PortalButton type="button" variant="outline" onClick={() => go('sign-in')}>
            Back to sign in
          </PortalButton>
        </>
      )}
    </>
  )
}
