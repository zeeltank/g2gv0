/** What the server takes with a ticket message (hp_erp `config/portal.php` and the document extensions), checked before anything is sent. */

export const MAX_ATTACHMENTS = 5
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

const EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'csv', 'jpg', 'jpeg', 'png', 'webp']

export const ATTACHMENT_ACCEPT = EXTENSIONS.map((extension) => `.${extension}`).join(',')

/** Why these files cannot be sent together, or null when they can. */
export function attachmentsProblem(files: ReadonlyArray<{ name: string; size: number }>): string | null {
  if (files.length > MAX_ATTACHMENTS) return `You can attach up to ${MAX_ATTACHMENTS} files to one message.`
  for (const file of files) {
    const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase() : ''
    if (!EXTENSIONS.includes(extension)) return `${file.name} is not a file type that can be sent. Use PDF, Word, Excel, PowerPoint, text, CSV or an image (JPG, PNG, WebP).`
    if (file.size > MAX_ATTACHMENT_BYTES) return `${file.name} is larger than 10 MB.`
  }
  return null
}
