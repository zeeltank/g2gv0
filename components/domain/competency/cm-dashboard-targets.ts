import {
  Award, BookOpen, CalendarClock, ClipboardCheck, GraduationCap, Network, Target, UserCheck, type LucideIcon,
} from 'lucide-react'
import {
  CAPABILITY_AUDIT_ACCESS_LINK,
  CENTERS_ACCESS_LINK,
  COMPETENCY_FRAMEWORK_ACCESS_LINK,
  COMPETENCY_LIBRARY_ACCESS_LINK,
  LMS_ASSESSMENTS_ACCESS_LINK,
  LMS_ASSIGNMENTS_ACCESS_LINK,
  LMS_CAPABILITY_GAP_INBOX_ACCESS_LINK,
  TALENT_CERTIFICATIONS_ACCESS_LINK,
  TALENT_DEVELOPMENT_ACCESS_LINK,
  TALENT_EMPLOYEE_PROFILES_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import type { DoNextTarget } from '@/lib/competency/dashboard-figures'

/**
 * WHERE EVERYTHING ON THE DASHBOARD GOES.
 *
 * Every target is a screen that exists in the menu today, reached through resolveAccessLink() so a profile that cannot see it is told so instead of being dropped on an unrelated
 * page. This file only names the places; the screen decides what is drawn and the container decides how to open them. The names are the menu's own names (the sidebar reads
 * "Competencies", "Frameworks & Requirements", "Competency Assessments", "Gap Inbox", "Approvals & Audit Trail"), because they are said to a person who cannot open the screen.
 */
export interface Destination {
  link: string
  /** Appended to the resolved path (the Frameworks & Requirements screen reads `?tab=`, the Approvals & Audit Trail screen too). */
  query?: string
  /** Named in the "you do not have access" message. */
  name: string
}

export const COMPETENCIES: Destination = { link: COMPETENCY_LIBRARY_ACCESS_LINK, name: 'Competencies' }
export const FRAMEWORKS: Destination = { link: COMPETENCY_FRAMEWORK_ACCESS_LINK, name: 'Frameworks & Requirements' }
export const ROLE_REQUIREMENTS: Destination = { link: COMPETENCY_FRAMEWORK_ACCESS_LINK, query: '?tab=requirements', name: 'Frameworks & Requirements' }
export const ASSESSMENTS: Destination = { link: LMS_ASSESSMENTS_ACCESS_LINK, name: 'Competency Assessments' }
export const CERTIFICATIONS: Destination = { link: TALENT_CERTIFICATIONS_ACCESS_LINK, name: 'Certifications' }
export const DEVELOPMENT: Destination = { link: TALENT_DEVELOPMENT_ACCESS_LINK, name: 'Development & Career Paths' }
export const EMPLOYEE_PROFILES: Destination = { link: TALENT_EMPLOYEE_PROFILES_ACCESS_LINK, name: 'Employee Profiles' }
export const GAP_INBOX: Destination = { link: LMS_CAPABILITY_GAP_INBOX_ACCESS_LINK, name: 'Gap Inbox' }
/** The whole screen: its activity timeline opens first. */
export const AUDIT: Destination = { link: CAPABILITY_AUDIT_ACCESS_LINK, name: 'Approvals & Audit Trail' }
/** The same screen on its Approvals tab, where competencies and frameworks sent for approval are decided (`?tab=approvals`, read once on open by the screen). */
export const APPROVALS: Destination = { link: CAPABILITY_AUDIT_ACCESS_LINK, query: '?tab=approvals', name: 'Approvals & Audit Trail' }
/** Where the people below a gap that already has a course are worked. */
export const ASSIGNMENTS: Destination = { link: LMS_ASSIGNMENTS_ACCESS_LINK, name: 'Assignments' }
export const CENTERS: Destination = { link: CENTERS_ACCESS_LINK, name: 'Centers' }

/** What a "do these next" row opens. */
export const DO_NEXT_DESTINATION: Record<DoNextTarget, Destination> = {
  plans: DEVELOPMENT,
  assessments: ASSESSMENTS,
  credentials: CERTIFICATIONS,
  gapInbox: GAP_INBOX,
  requirements: ROLE_REQUIREMENTS,
}

/** Each kind of calendar event: its icon, and the screen that deals with it. */
export const CALENDAR_KINDS: Record<string, { icon: LucideIcon; destination: Destination }> = {
  assessment_due: { icon: ClipboardCheck, destination: ASSESSMENTS },
  cycle_start: { icon: CalendarClock, destination: ASSESSMENTS },
  cycle_end: { icon: CalendarClock, destination: ASSESSMENTS },
  credential_expiry: { icon: Award, destination: CERTIFICATIONS },
  plan_due: { icon: Target, destination: DEVELOPMENT },
  learning_due: { icon: GraduationCap, destination: ASSIGNMENTS },
}

/** The Create menu for this person: only HR and admin may rate other people, so everyone else is not offered a button that leads to a screen where they can only rate themselves. */
export function quickActionsFor(canRateOthers: boolean) {
  return QUICK_ACTIONS.filter((qa) => canRateOthers || qa.to !== EMPLOYEE_PROFILES)
}

/**
 * SHORTCUTS, NOT A SECOND CREATION PATH. The old "Create New" dialog posted assessments, plans and certificates with no person attached; each of these jobs now has a real screen
 * that asks for what it needs, and the Create menu opens it. There is one place for them (the menu), not two.
 *
 * Since 15 Dec 2026 this menu is also where the six screens the old "library at a glance" strip linked to are reached from the Dashboard (competencies, frameworks and role requirements,
 * assessments, credentials, development plans, people), each by the job it does.
 */
export const QUICK_ACTIONS: { label: string; hint: string; icon: LucideIcon; to: Destination }[] = [
  { label: 'Add a competency', hint: 'Competencies', icon: BookOpen, to: COMPETENCIES },
  { label: 'Set role requirements', hint: 'Frameworks & Requirements', icon: Network, to: ROLE_REQUIREMENTS },
  { label: 'Rate someone’s capability', hint: 'Employee Profiles', icon: UserCheck, to: EMPLOYEE_PROFILES },
  { label: 'Launch an assessment', hint: 'Competency Assessments', icon: ClipboardCheck, to: ASSESSMENTS },
  { label: 'Create a development plan', hint: 'Development & Career Paths', icon: Target, to: DEVELOPMENT },
  { label: 'Add a certification', hint: 'Certifications', icon: Award, to: CERTIFICATIONS },
]
