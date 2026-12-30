/**
 * Tests of "Documents filed for you" on My HR (exit closes the doors): the answer of the document list as the server sends it, and the few things a test needs to hold an answer back. Importing this
 * file does NOT install the fake browser; a test imports `../scaffolds/dom-test-kit` first, as every DOM test of this repo does.
 */

import type { AccountDocument, AccountDocumentsResponse } from '../../services/account'

export { CONTEXT, refusal } from '../talent/exit-access-kit'

/** The sentence the server gives a person whose work access is closed (the one My HR shows at its top). */
export const FORMER = 'Your last working day was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027.'

/** One document of the person's own record, as `GET account/documents` sends it. */
export function doc(over: Partial<AccountDocument> = {}): AccountDocument {
  return {
    id: 21,
    title: 'Relieving letter',
    document_type: 'relieving_letter',
    category: 'personnel',
    original_file_name: 'relieving-letter.pdf',
    mime_type: 'application/pdf',
    size: 52113,
    visibility: 'private',
    processing_status: 'done',
    source_system: null,
    document_date: '2026-12-18',
    created_at: '2026-12-19 10:15:00',
    ...over,
  }
}

/** The answer with three documents: one titled as its kind, one filed without a date of its own, one with no file name and a kind the server has no label for. */
export const FILED: AccountDocumentsResponse = {
  status: 200,
  data: [
    doc({ id: 21, title: 'Relieving letter', document_type: 'relieving_letter', original_file_name: 'relieving-letter.pdf', document_date: '2026-12-18' }),
    doc({ id: 22, title: 'Experience letter for Asha Patel', document_type: 'experience_letter', original_file_name: 'experience.pdf', document_date: null, created_at: '2026-12-19 10:15:00' }),
    doc({ id: 23, title: 'Form 16 2026', document_type: 'form_16', original_file_name: null, mime_type: null, document_date: '2026-04-01' }),
  ],
  document_types: { personnel: { relieving_letter: 'Relieving letter', experience_letter: 'Experience letter' }, organization: {} },
}

/** The answer when nothing is filed (an empty list of kinds is sent as `[]` by the server's language). */
export const NOTHING: AccountDocumentsResponse = { status: 200, data: [], document_types: { personnel: [], organization: [] } as never }

/** A promise settled later, by the test: how an answer is held back while something on screen is looked at. */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })

  return { promise, resolve, reject }
}

/** Bytes of a letter, as a download answers. */
export function bytes(text = '%PDF-1.4 relieving letter'): Blob {
  return new Blob([text], { type: 'application/pdf' })
}
