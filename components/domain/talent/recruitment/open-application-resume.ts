import { useCallback, useState } from 'react'

import { recruitmentService } from '@/services/talent/recruitment'
import { openBlankTab, sendTabTo } from '../interviews/open-resume'

/**
 * OPENING A CANDIDATE'S RESUME FROM HR'S SCREENS (Talent interviewer programme, wave 4, slice S8b front end, 28 Dec 2026).
 *
 * One place for every screen that opens the resume of an application: the candidate drawer ("Open resume", "View Resume", "Download Resume"), the Candidates row menu ("Open resume") and the
 * candidate profile ("Résumé", "Open"). The stored address of a resume is a PUBLIC one; once the files are made private it only works for a visitor who is let in, so these screens ask the server
 * for a short-lived signed address first (GET talent/applications/{id}/resume-link, five minutes, made on the server, audited) and open THAT.
 *
 * The order of what happens when somebody presses the button:
 *   1. A blank tab is opened NOW, inside the press, cut off from this page (`openBlankTab`, the same two lines My interviews uses). The signed address is asked for AFTER the press, and a browser
 *      counts a tab opened then as one the page opened by itself and blocks it.
 *   2. The signed address is asked for. When it comes (a web address), the tab is sent to it.
 *   3. When the call fails, whatever the reason (the server is the older kind and has no such route: 404; a refusal; a server that is down; the server's own 404 "The resume could not be opened. It
 *      may not be on file."), the tab is sent to the STORED address, exactly as these screens always opened it.
 *   4. When there is neither a signed address nor a stored one, the empty tab is CLOSED again and ONE plain sentence says the resume could not be opened.
 *
 * Only a web address (http or https) is ever opened, signed or stored. Nothing is kept: the address is not put on the page, in a state, in storage or in a log, and an address that has been used is
 * gone. "Download Resume" asks the same way and then saves the file the way it always did (the one place that does not open a tab).
 */

/** The one sentence said when a resume cannot be opened. They are the words of the server's own 404 for a resume that is not on file, so the person hears the same thing from either side. */
export const RESUME_NOT_OPENED = 'The resume could not be opened. It may not be on file.'

/** Said when the browser would not open a tab at all (a pop-up blocker); the address is not shown, the person is told what to do. */
export const RESUME_TAB_REFUSED = 'Your browser did not open a new tab. Allow pop-ups for this site, then press the button again.'

export interface ResumeTarget {
  /** The application the resume belongs to (the number the drawer, the row and the profile all call the candidate's id). */
  applicationId: string | number | null | undefined
  /** The address the application row holds (`resume_path`): what these screens opened before there was a signed one. */
  storedAddress: string | null | undefined
}

export type ResumeVia = 'signed' | 'stored'

export interface ResumeOutcome {
  /** A tab was sent to the resume. */
  opened: boolean
  /** Which address it was: the signed one the server made, or the stored one (an older server, or a server that could not sign it). Null when nothing was opened. */
  via: ResumeVia | null
  /** The one plain sentence to say, or null when there is nothing to say. */
  message: string | null
}

/** An address that may be opened: absolute, http or https. The text is returned as it was (trimmed), so the stored address is opened exactly as stored. Anything else is no address at all. */
function webAddress(address: string | null | undefined): string | null {
  const text = typeof address === 'string' ? address.trim() : ''
  if (text === '' || !/^https?:\/\//i.test(text)) return null

  try {
    return /^https?:$/i.test(new URL(text).protocol) ? text : null
  } catch {
    return null
  }
}

/** A number the server can look an application up by. */
function hasApplication(id: ResumeTarget['applicationId']): id is string | number {
  if (id === null || id === undefined || (typeof id === 'string' && id.trim() === '')) return false
  const number = Number(id)

  return Number.isInteger(number) && number > 0
}

/**
 * The address to open: the signed one when the server hands one out, else the stored one, else null. A failed call is never an error here: it only means "use the stored address".
 * Asking costs one request, and the server writes one audit line for each address it hands out.
 */
export async function resolveApplicationResume(target: ResumeTarget): Promise<{ url: string; via: ResumeVia } | null> {
  if (hasApplication(target.applicationId)) {
    try {
      const signed = webAddress((await recruitmentService.getApplicationResumeLink(target.applicationId)).url)
      if (signed) return { url: signed, via: 'signed' }
    } catch {
      // an older server (404, no such route), a refusal, a failed call or the server's own "not on file": the stored address is tried below, as before the signed link existed
    }
  }

  const stored = webAddress(target.storedAddress)

  return stored ? { url: stored, via: 'stored' } : null
}

/** Sends the tab to the address; false when the tab is gone or the browser would not let the address be set. */
function sendTab(tab: Window | null, url: string): boolean {
  try {
    return sendTabTo(tab, url)
  } catch {
    return false
  }
}

/**
 * Opens the resume of an application in a new tab. CALL IT FROM THE CLICK HANDLER ITSELF, before anything is awaited: the blank tab has to be opened inside the press (see the top of this file).
 * It never throws: the outcome says what happened, and `message` is the sentence to show when there is one.
 */
export async function openApplicationResume(target: ResumeTarget): Promise<ResumeOutcome> {
  const tab = openBlankTab()
  const found = await resolveApplicationResume(target)

  if (!found) {
    tab?.close()

    return { opened: false, via: null, message: RESUME_NOT_OPENED }
  }

  if (sendTab(tab, found.url)) return { opened: true, via: found.via, message: null }

  if (tab === null) return { opened: false, via: null, message: RESUME_TAB_REFUSED }

  // the person closed the tab before the address came: nothing to say and nothing to close
  if (tab.closed) return { opened: false, via: null, message: null }

  // the tab is there but the browser would not take the address: it is closed again rather than left blank, and the sentence is said
  tab.close()

  return { opened: false, via: null, message: RESUME_NOT_OPENED }
}

/**
 * "Download Resume": the same address, asked for the same way, saved the way the button always did (an ordinary link with a file name, no tab of its own). It never throws.
 * When there is no address at all the sentence is said and nothing happens.
 */
export async function downloadApplicationResume(target: ResumeTarget, fileName: string): Promise<ResumeOutcome> {
  const found = await resolveApplicationResume(target)
  if (!found) return { opened: false, via: null, message: RESUME_NOT_OPENED }

  const link = document.createElement('a')
  link.href = found.url
  link.download = fileName
  link.rel = 'noopener noreferrer'
  document.body.appendChild(link)
  link.click()
  link.remove()

  return { opened: true, via: found.via, message: null }
}

interface ResumeState {
  busy: boolean
  message: string | null
  /** Which button the sentence belongs to, so it is drawn beside that button only. */
  place: string | null
}

/**
 * What a screen with resume buttons keeps: whether a press is still being answered (the buttons are held until it is, so a double press cannot open two tabs and ask twice) and the sentence to
 * say, tagged with the button it belongs to. `open` must be called straight from the press (see `openApplicationResume`).
 */
export function useApplicationResume() {
  const [state, setState] = useState<ResumeState>({ busy: false, message: null, place: null })

  const run = useCallback((place: string, work: () => Promise<ResumeOutcome>) => {
    setState({ busy: true, message: null, place })

    return work().then(
      (outcome) => setState({ busy: false, message: outcome.message, place }),
      () => setState({ busy: false, message: RESUME_NOT_OPENED, place }),
    )
  }, [])

  /** The resume in a new tab. `place` names the button, for `messageAt`. */
  const open = useCallback((target: ResumeTarget, place = 'resume') => run(place, () => openApplicationResume(target)), [run])

  /** The resume as a saved file. */
  const download = useCallback((target: ResumeTarget, fileName: string, place = 'resume') => run(place, () => downloadApplicationResume(target, fileName)), [run])

  /** The sentence of the last press, when it was at this place and there is one. */
  const messageAt = useCallback((place: string) => (state.place === place ? state.message : null), [state])

  return { busy: state.busy, open, download, messageAt }
}
