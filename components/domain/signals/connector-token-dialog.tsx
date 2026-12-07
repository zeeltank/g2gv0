'use client'

import { useState } from 'react'
import { AlertCircle, Check, CheckCircle2, Copy, KeyRound, Loader2, ShieldCheck } from 'lucide-react'
import { PlatformMailIcon, PlatformTelegramIcon, PlatformWhatsAppIcon } from './platform-icons'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { LaravelContext } from '@/lib/laravel-context'
import { apiErrorText } from '@/lib/api-messages'
import {
  opportunitiesService,
  type DataConnectorInfo,
  type NewsletterWebhook,
  type TokenConnectResponse,
  type WhatsAppWebhook,
} from '@/services/signals/opportunities'

export interface ConnectorTokenDialogProps {
  context: LaravelContext
  open: boolean
  /** A Telegram or WhatsApp connector that already exists on the server. */
  connector: DataConnectorInfo | null
  onClose: () => void
  /** Called once the server confirmed the connection, with the message to show and the connector as the server saved it. */
  onConnected: (message: string, connector: DataConnectorInfo) => void
}

type Webhook = WhatsAppWebhook

/**
 * Connect a Telegram channel/group or a WhatsApp Business number with credentials typed here. The form lives INSIDE DialogContent (mounted when the dialog
 * opens, unmounted after it closes), so every open starts empty and nothing typed, and no verify token, survives a close. Secrets go only in the POST body.
 */
export function ConnectorTokenDialog(props: ConnectorTokenDialogProps) {
  const { open, connector, onClose } = props
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto p-6 sm:rounded-2xl">
        {connector && (connector.type === 'newsletter_inbound'
          ? <NewsletterBody key={connector.id} {...props} connector={connector} />
          : <TokenBody key={connector.id} {...props} connector={connector} />)}
      </DialogContent>
    </Dialog>
  )
}

function TokenBody({ context, connector, onClose, onConnected }: ConnectorTokenDialogProps & { connector: DataConnectorInfo }) {
  const isWhatsApp = connector.type === 'whatsapp_business'
  const Icon = isWhatsApp ? PlatformWhatsAppIcon : PlatformTelegramIcon

  const [botToken, setBotToken] = useState('')
  const [chat, setChat] = useState(connector.external_account_id ?? '')
  const [phoneNumberId, setPhoneNumberId] = useState(connector.external_account_id ?? '')
  const [accessToken, setAccessToken] = useState('')
  const [appSecret, setAppSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // WhatsApp only: the one and only copy of the verify token. It lives in this component's state and nowhere else.
  const [webhook, setWebhook] = useState<Webhook | null>(null)
  const [copied, setCopied] = useState<'url' | 'token' | null>(null)

  const clearSecrets = () => { setBotToken(''); setAccessToken(''); setAppSecret('') }
  const close = () => { clearSecrets(); setWebhook(null); onClose() }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)

    let body: Parameters<typeof opportunitiesService.connectWithCredentials>[2]
    if (isWhatsApp) {
      if (!phoneNumberId.trim()) { setError('Enter the Phone number ID.'); return }
      if (!accessToken.trim()) { setError('Enter the access token.'); return }
      if (!appSecret.trim()) { setError('Enter the app secret.'); return }
      body = { phone_number_id: phoneNumberId.trim(), access_token: accessToken.trim(), app_secret: appSecret.trim() }
    } else {
      if (!botToken.trim()) { setError('Enter the bot token.'); return }
      if (!chat.trim()) { setError('Enter the channel (@username) or the chat id.'); return }
      body = { bot_token: botToken.trim(), chat: chat.trim() }
    }

    setBusy(true)
    try {
      const res = await opportunitiesService.connectWithCredentials(context, connector.id, body)
      clearSecrets()
      const message = res.message || `Connected ${res.data?.account_name || connector.name}. You can now sync.`
      if (isWhatsApp && res.webhook && 'verify_token' in res.webhook) {
        setWebhook(res.webhook)
        onConnected(message, res.data)
      } else {
        onConnected(message, res.data)
        setWebhook(null)
        onClose()
      }
    } catch (cause) {
      // The server's own message (422 / 409), unchanged. The secrets stay out of the error and are not kept after a failure either.
      clearSecrets()
      setError(apiErrorText(cause, 'Could not connect with these credentials.'))
    } finally {
      setBusy(false)
    }
  }

  const copy = async (which: 'url' | 'token', value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(which)
      setTimeout(() => setCopied((c) => (c === which ? null : c)), 1600)
    } catch {
      setError('Could not copy automatically. Select the text and copy it.')
    }
  }

  return (
    <>
      <DialogHeader className="space-y-1.5 border-b border-border pb-2">
        <div className="flex items-center gap-2">
          <div className={`rounded-xl p-2 ${isWhatsApp ? 'bg-emerald-50 text-[#25d366]' : 'bg-sky-50 text-[#229ed9]'}`}>
            <Icon className="size-5" />
          </div>
          <div>
            <DialogTitle className="text-lg font-bold text-foreground">
              {webhook ? 'WhatsApp connected: finish the webhook' : isWhatsApp ? 'Connect WhatsApp Business' : 'Connect Telegram'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {connector.name}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="flex-1">{error}</p>
        </div>
      )}

      {webhook ? (
        <div className="space-y-4 pt-2" data-testid="webhook-once">
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>The number is connected. In the Meta dashboard, subscribe the webhook below to the <strong>{webhook.subscribe_field}</strong> field.</p>
          </div>

          <div className="space-y-1">
            <label htmlFor="wa-webhook-url" className="text-xs font-medium text-foreground">Callback URL</label>
            <div className="flex gap-2">
              <Input id="wa-webhook-url" readOnly value={webhook.url} onFocus={(e) => e.currentTarget.select()} className="h-9 bg-background font-mono text-xs" />
              <Button type="button" variant="outline" size="sm" onClick={() => void copy('url', webhook.url)} className="h-9 shrink-0 gap-1.5 text-xs" aria-label="Copy webhook URL">
                {copied === 'url' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copied === 'url' ? 'Copied' : 'Copy URL'}
              </Button>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="wa-verify-token" className="text-xs font-medium text-foreground">Verify token</label>
            <div className="flex gap-2">
              <Input id="wa-verify-token" readOnly value={webhook.verify_token} onFocus={(e) => e.currentTarget.select()} className="h-9 bg-background font-mono text-xs" />
              <Button type="button" variant="outline" size="sm" onClick={() => void copy('token', webhook.verify_token)} className="h-9 shrink-0 gap-1.5 text-xs" aria-label="Copy verify token">
                {copied === 'token' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copied === 'token' ? 'Copied' : 'Copy token'}
              </Button>
            </div>
          </div>

          {webhook.instructions && <p className="text-xs text-muted-foreground">{webhook.instructions}</p>}

          <div role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p><strong>This verify token is shown only once.</strong> It cannot be shown again after you close this window. Reconnecting this number creates a new token, and the webhook in Meta must then be updated.</p>
          </div>

          <div className="flex justify-end border-t border-border pt-3">
            <Button type="button" onClick={close}>I have saved it, close</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 pt-2" autoComplete="off">
          {isWhatsApp ? (
            <>
              <Instructions steps={[
                'In the Meta developer dashboard, add the WhatsApp product (Cloud API) to your app and open API Setup.',
                'Copy the Phone number ID of the business number to monitor.',
                'Create a permanent access token (System User) with the whatsapp_business_messaging permission, and copy the app secret from App settings > Basic.',
                'After connecting, this window shows a webhook URL and verify token. Add them in WhatsApp > Configuration and subscribe to the "messages" field.',
              ]} />
              <Field id="wa-phone" label="Phone number ID" value={phoneNumberId} onChange={setPhoneNumberId} placeholder="e.g. 109876543210987" />
              <Field id="wa-access" label="Access token" secret value={accessToken} onChange={setAccessToken} placeholder="Paste the access token" />
              <Field id="wa-secret" label="App secret" secret value={appSecret} onChange={setAppSecret} placeholder="Paste the app secret" />
            </>
          ) : (
            <>
              <Instructions steps={[
                'In Telegram, open @BotFather, send /newbot and copy the bot token it gives you.',
                'Add the bot to your channel as an administrator, or add it to your group.',
                'Enter the channel @username (e.g. @mychannel) or the numeric chat id (e.g. -1001234567890) below.',
              ]} />
              <Field id="tg-token" label="Bot token" secret value={botToken} onChange={setBotToken} placeholder="Paste the bot token from @BotFather" />
              <Field id="tg-chat" label="Channel or group" value={chat} onChange={setChat} placeholder="@channelname or -100…" />
            </>
          )}

          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden /> Stored encrypted. These secrets are never shown again.
          </p>

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy} className="gap-2">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              {isWhatsApp ? 'Connect WhatsApp' : 'Connect Telegram'}
            </Button>
          </div>
        </form>
      )}
    </>
  )
}

function Instructions({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-1.5 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs text-foreground">
      {steps.map((step, i) => (
        <li key={step} className="flex items-start gap-2">
          <span className="mt-px flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">{String.fromCharCode(65 + i)}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  )
}

function Field({ id, label, value, onChange, placeholder, secret = false }: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  secret?: boolean
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium text-foreground">{label} <span className="text-destructive">*</span></label>
      <Input
        id={id}
        type={secret ? 'password' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={secret ? 'new-password' : 'off'}
        spellCheck={false}
        className="h-9 bg-background text-xs"
      />
    </div>
  )
}

/**
 * Newsletter inbound: nothing to type but an optional sender filter. Connecting makes the server generate the webhook address and the signing secret; they are
 * shown here ONCE (state of this component only) and the server never returns them again.
 */
function NewsletterBody({ context, connector, onClose, onConnected }: ConnectorTokenDialogProps & { connector: DataConnectorInfo }) {
  const [sender, setSender] = useState(connector.external_account_id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hook, setHook] = useState<NewsletterWebhook | null>(null)
  const [copied, setCopied] = useState<'url' | 'secret' | null>(null)
  const close = () => { setHook(null); onClose() }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await opportunitiesService.connectWithCredentials(context, connector.id, { sender: sender.trim() })
      const message = res.message || `Connected ${connector.name}. Messages you forward to the address are analysed on the next sync.`
      if (res.webhook && 'signing_secret' in res.webhook) {
        setHook(res.webhook)
        onConnected(message, res.data)
      } else {
        onConnected(message, res.data)
        onClose()
      }
    } catch (cause) {
      setError(apiErrorText(cause, 'Could not connect this newsletter source.'))
    } finally {
      setBusy(false)
    }
  }

  const copy = async (which: 'url' | 'secret', value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(which)
      setTimeout(() => setCopied((c) => (c === which ? null : c)), 1600)
    } catch {
      setError('Could not copy automatically. Select the text and copy it.')
    }
  }

  return (
    <>
      <DialogHeader className="space-y-1.5 border-b border-border pb-2">
        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600"><PlatformMailIcon className="size-5" /></div>
          <div>
            <DialogTitle className="text-lg font-bold text-foreground">{hook ? 'Newsletter connected: set up the forwarding' : 'Connect a newsletter source'}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">{connector.name}</DialogDescription>
          </div>
        </div>
      </DialogHeader>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="flex-1">{error}</p>
        </div>
      )}

      {hook ? (
        <div className="space-y-4 pt-2" data-testid="newsletter-webhook-once">
          <div role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p><strong>Nothing arrives until you set up the forwarding.</strong> G2G does not read any mailbox. Have a mail rule, inbound-email service or small script you control POST each newsletter to the address below, signed with the secret.</p>
          </div>
          <div className="space-y-1">
            <label htmlFor="nl-url" className="text-xs font-medium text-foreground">Webhook address</label>
            <div className="flex gap-2">
              <Input id="nl-url" readOnly value={hook.url} onFocus={(e) => e.currentTarget.select()} className="h-9 bg-background font-mono text-xs" />
              <Button type="button" variant="outline" size="sm" onClick={() => void copy('url', hook.url)} className="h-9 shrink-0 gap-1.5 text-xs" aria-label="Copy webhook address">
                {copied === 'url' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copied === 'url' ? 'Copied' : 'Copy URL'}
              </Button>
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="nl-secret" className="text-xs font-medium text-foreground">Signing secret</label>
            <div className="flex gap-2">
              <Input id="nl-secret" readOnly value={hook.signing_secret} onFocus={(e) => e.currentTarget.select()} className="h-9 bg-background font-mono text-xs" />
              <Button type="button" variant="outline" size="sm" onClick={() => void copy('secret', hook.signing_secret)} className="h-9 shrink-0 gap-1.5 text-xs" aria-label="Copy signing secret">
                {copied === 'secret' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copied === 'secret' ? 'Copied' : 'Copy secret'}
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Header <code>{hook.signature_header}</code>: {hook.signature_format}</p>
          <p className="text-xs text-muted-foreground">Body: {hook.body_format}</p>
          <div role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p><strong>The address and secret are shown only once.</strong> They cannot be shown again after you close this window. Connecting again creates new ones and the old ones stop working.</p>
          </div>
          <div className="flex justify-end border-t border-border pt-3">
            <Button type="button" onClick={close}>I have saved it, close</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 pt-2" autoComplete="off">
          <Instructions steps={[
            'Choose which newsletters you want analysed. You forward them yourself; G2G never logs into your mailbox.',
            'Optionally limit the source to one sender address or domain below. Anything else forwarded to this connector is ignored.',
            'After connecting, this window shows a signed webhook address and secret to give to your mail rule or forwarding script.',
          ]} />
          <div className="space-y-1">
            <label htmlFor="nl-sender" className="text-xs font-medium text-foreground">Accepted sender (optional)</label>
            <Input id="nl-sender" value={sender} onChange={(e) => setSender(e.target.value)} placeholder="news@vendor.com or vendor.com" autoComplete="off" spellCheck={false} className="h-9 bg-background text-xs" />
          </div>
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden /> Stored encrypted. The address and secret are never shown again.
          </p>
          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3">
            <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy} className="gap-2">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              Generate webhook
            </Button>
          </div>
        </form>
      )}
    </>
  )
}
