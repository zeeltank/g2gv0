/**
 * The mail-server presets of the Add e-mail account form.
 *
 * A preset fills the server and the port and nothing else: the address, the display name and the password are the person's own. "Other" fills nothing and
 * leaves what was typed.
 */

export interface EmailPreset {
  id: 'gmail' | 'microsoft365' | 'other'
  label: string
  server: string
  port: string
  /** Said under the presets when this one is chosen. */
  note: string | null
}

export const EMAIL_PRESETS: readonly EmailPreset[] = [
  {
    id: 'gmail',
    label: 'Gmail',
    server: 'smtp.gmail.com',
    port: '587',
    note: 'Gmail needs an app password. Your normal Gmail password will not work here: create an app password in your Google account and paste that.',
  },
  {
    id: 'microsoft365',
    label: 'Microsoft 365',
    server: 'smtp.office365.com',
    port: '587',
    note: null,
  },
  {
    id: 'other',
    label: 'Other',
    server: '',
    port: '',
    note: null,
  },
]

/**
 * Applies a preset to the form's server and port. "Other" returns them untouched, so choosing it never wipes what somebody typed.
 */
export function applyPreset(id: EmailPreset['id'], current: { server: string; port: string }): { server: string; port: string } {
  const preset = EMAIL_PRESETS.find((candidate) => candidate.id === id)

  if (!preset || preset.id === 'other') return { server: current.server, port: current.port }

  return { server: preset.server, port: preset.port }
}
