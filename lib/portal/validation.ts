/** Checks made before sending, so a mistake is shown next to its field without a round trip. The server checks again. */

/** Mirrors config('documents.allowed_extensions') and config('portal.uploads') in hp_erp. */
export const ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'csv', 'jpg', 'jpeg', 'png', 'webp',
]
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_FILES = 5

/**
 * Everything sent with one message travels through this app's server on its way to the backend, and the host
 * limits a request body (Vercel: 4.5 MB). Staying under it here says so in words instead of failing on send.
 * A host without that limit can raise it with NEXT_PUBLIC_PORTAL_MAX_UPLOAD_MB (up to the backend's 10 MB a file).
 */
export const MAX_TOTAL_MB = Math.min(50, Math.max(1, Number(process.env.NEXT_PUBLIC_PORTAL_MAX_UPLOAD_MB) || 4))
export const MAX_TOTAL_BYTES = MAX_TOTAL_MB * 1024 * 1024
export const FILE_LIMIT_MB = Math.min(10, MAX_TOTAL_MB)

export const SUBJECT_MAX = 191
export const TEXT_MAX = 10000
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

export type FieldErrors = Partial<Record<string, string>>

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

/** Adds the files the person picked to the ones already listed, and says why any were left out. */
export function addFiles(existing: File[], incoming: File[]): { files: File[]; problem: string | null } {
  const files = [...existing]
  const problems: string[] = []
  for (const file of incoming) {
    if (files.some((f) => f.name === file.name && f.size === file.size)) continue
    if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
      problems.push(`${file.name} is not a type we can accept.`)
    } else if (file.size > Math.min(MAX_FILE_BYTES, MAX_TOTAL_BYTES)) {
      problems.push(`${file.name} is larger than ${FILE_LIMIT_MB}\u00a0MB.`)
    } else if (files.length >= MAX_FILES) {
      problems.push(`You can add up to ${MAX_FILES} files. ${file.name} was not added.`)
    } else if (files.reduce((sum, f) => sum + f.size, 0) + file.size > MAX_TOTAL_BYTES) {
      problems.push(`Together the files must be under ${MAX_TOTAL_MB}\u00a0MB. ${file.name} was not added.`)
    } else {
      files.push(file)
    }
  }
  return { files, problem: problems.length ? problems.join(' ') : null }
}

export function checkRequest(values: { subject: string; description: string }): FieldErrors {
  const errors: FieldErrors = {}
  if (!values.subject.trim()) errors.subject = 'Write a short title, for example “Cannot sign in”.'
  else if (values.subject.trim().length > SUBJECT_MAX) errors.subject = `Keep the title under ${SUBJECT_MAX} characters.`
  if (!values.description.trim()) errors.description = 'Tell us what happened or what you need.'
  else if (values.description.length > TEXT_MAX) errors.description = 'This is too long. Keep it under 10,000 characters, or add a file.'
  return errors
}

export function checkReply(message: string): FieldErrors {
  if (!message.trim()) return { message: 'Write your reply before sending.' }
  if (message.length > TEXT_MAX) return { message: 'This is too long. Keep it under 10,000 characters, or add a file.' }
  return {}
}

export function checkNewPassword(password: string, confirm: string): FieldErrors {
  const errors: FieldErrors = {}
  if (password.length < PASSWORD_MIN) errors.password = `Use at least ${PASSWORD_MIN} characters.`
  else if (password.length > PASSWORD_MAX) errors.password = `Use ${PASSWORD_MAX} characters or fewer.`
  if (!confirm) errors.confirm = 'Type the new password again.'
  else if (confirm !== password) errors.confirm = 'The two passwords are not the same.'
  return errors
}

/**
 * The API answers a failed check with one sentence ("The description field is required.") and no field name.
 * This finds the field the sentence is about, so the message can sit next to it.
 */
export function fieldFromMessage(message: string, names: string[]): string | null {
  const lower = message.toLowerCase()
  return names.find((name) => new RegExp(`\\b${name.toLowerCase()}\\b`).test(lower)) ?? null
}
