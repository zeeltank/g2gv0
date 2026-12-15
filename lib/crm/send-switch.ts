/**
 * The switch in front of the three Next send routes (COM-002, owner decision D8 of the Communication work).
 *
 * `/api/crm/bulk-message` and its two proxies (`/api/communication/send-sms`, `/api/communication/send-whatsapp`) send e-mail, SMS and WhatsApp straight from this process, and none
 * of the safety checks the Laravel side applies stand in front of them (no consent or suppression check, no daily cap, no per-organisation e-mail switch, no outreach gate). Until the
 * dialogs that use them move to the gated send, they refuse, unless the server's own environment says `COMM_NEXT_SEND_ENABLED=true`.
 *
 * ON means exactly the word `true`, in any case, with spaces around it ignored. Anything else, including a missing value, `1`, `yes`, `on` or a typo, is OFF: a switch that guards against
 * sending must fail towards not sending.
 *
 * Read per call and never at import: a value captured when the module loads would go stale or be frozen into a build, and a refusal must also work with no argument, because that is how
 * the routes call it. A refusal touches nothing else (no database, no sign-in check, no network), which is why each route calls it as the very first statement of its handler.
 */

/** The environment as the switch reads it: `process.env`, or a plain object in a test. */
export type SendSwitchEnv = Record<string, string | undefined>

export function sendingSwitchIsOn(env: SendSwitchEnv = process.env): boolean {
  const value = env.COMM_NEXT_SEND_ENABLED

  return typeof value === 'string' && value.trim().toLowerCase() === 'true'
}

/**
 * The body of the refusal, in the shape every caller already reads when a send fails: `success: false` and a `message`. services/crm/index.ts throws `message` as the error the dialog
 * shows, and lib/communication/dispatch-store.ts stores it as the reason on the failed row; a body without `message` would show their generic "Failed to dispatch" text instead of this
 * sentence. `code` is the stable word for anything that needs to tell this refusal from other failures.
 */
export const SEND_SWITCHED_OFF = Object.freeze({
  success: false,
  code: 'send_switched_off',
  message: 'Sending from this screen is switched off. Messages go out from the Communication screen once your organisation is switched on for sending.',
} as const)

/**
 * The refusal (HTTP 503, JSON) while the switch is off, or null when sending is allowed. A new Response every time: one shared Response could be read only once, and the second
 * refused request would fail with "body already used" instead of the sentence.
 */
export function refuseWhenSwitchedOff(env: SendSwitchEnv = process.env): Response | null {
  if (sendingSwitchIsOn(env)) return null

  return new Response(JSON.stringify(SEND_SWITCHED_OFF), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  })
}
