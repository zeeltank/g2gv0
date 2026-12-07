import { courseCertificateRow, type CertificateTone } from './course-certificates'
import type { LearningCertificate } from '../../services/lms/learning'
import type { RegisterCourseCertificate } from '../../services/competency/certifications'

/**
 * HOW A COURSE CERTIFICATE IS WORDED IN THE CERTIFICATION REGISTER (PL4d, 7 Dec 2026; owner decision DEC7 = A: two kinds of certificate).
 *
 * A professional credential is something HR verifies and may have a valid-until date. A course certificate is issued by the Learning area when somebody finishes a course: it has
 * a number, a public verification code, and (almost always) no end date. The register's second tab lists the second kind for the organisation's people, read-only.
 *
 * The wording of one certificate - the title, "Issued 12 Oct 2026", "Does not expire", the status chip - is the ONE function the person's own page already uses
 * (`courseCertificateRow`, QF15); this file adds only what a register row needs on top of it: who it belongs to. The server sends the LMS list's own keys, so the row can be
 * completed with blanks for the keys the wording never reads and passed straight through - nothing here re-derives a state.
 */

export interface RegisterCourseRow {
  id: number
  title: string
  /** The person, or a sentence when the account has no name. */
  person: string
  employeeNo: string | null
  number: string
  issuedText: string
  expiryText: string
  statusLabel: string
  tone: CertificateTone
  verificationCode: string | null
}

/** The LMS fields the QF15 wording never reads, filled so the register's row can be passed to it unchanged. */
const UNREAD: Pick<LearningCertificate, 'skill_id' | 'description' | 'tags' | 'supersedes' | 'reissued_at' | 'display_image' | 'subject_category' | 'skill_title'> = {
  skill_id: null,
  description: null,
  tags: null,
  supersedes: null,
  reissued_at: null,
  display_image: null,
  subject_category: null,
  skill_title: null,
}

export function registerCourseRow(c: RegisterCourseCertificate): RegisterCourseRow {
  const base = courseCertificateRow({ ...UNREAD, ...c, course_id: c.course_id ?? 0 })

  return {
    id: base.id,
    title: c.title?.trim() || base.title,
    person: c.learner_name?.trim() || `User ${c.user_id}`,
    employeeNo: c.employee_no ?? null,
    number: base.number,
    issuedText: base.issuedText,
    expiryText: base.expiryText,
    statusLabel: base.statusLabel,
    tone: base.tone,
    verificationCode: base.verificationCode,
  }
}

/** The sentence when there is nothing to list. A search that finds nothing is not the same as an organisation with no course certificates. */
export function emptyCourseRegisterText(search: string, available: boolean): { title: string; description: string } {
  if (!available) {
    return {
      title: 'The Learning area is not set up here',
      description: 'This organisation has no Learning certificates to list.',
    }
  }
  if (search.trim() !== '') {
    return {
      title: 'No course certificate matches your search',
      description: `Nothing matches "${search.trim()}". Try a person's name, an employee number, a course or a certificate number.`,
    }
  }
  return {
    title: 'No course certificates yet',
    description: 'Course certificates appear here when people finish a course in Learning. They do not wait for HR to verify them.',
  }
}
