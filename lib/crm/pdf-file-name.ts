/**
 * The name a downloaded invoice or quote PDF is saved under, like `invoice-INV-2026-27-00042.pdf`.
 *
 * A document number may hold a character a file name cannot (the slash of a numbered series, `INV/2026-27/00042`): every run of anything but letters, digits, dots, underscores and dashes
 * becomes one dash, which is the rule the server uses for the copy it stores, so both names agree. The random code the system makes without a series (`INV-AB12CD34`) comes out as it is.
 * `fallback` (the record's id) is used when the document has no number.
 */
export function pdfFileName(kind: 'invoice' | 'quote', number: string | null | undefined, fallback: string): string {
  const base = String(number ?? fallback).replace(/[^A-Za-z0-9._-]+/g, '-')

  return `${kind}-${base}.pdf`
}
