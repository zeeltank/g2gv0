import { createLazyComponent, type ContentRoute } from './use-content-map-utils'

const LmsDashboard = createLazyComponent(() => import('@/domain/lms/dashboard').then((m) => ({ default: m.LmsDashboard })))
const LearningCatalog = createLazyComponent(() => import('@/domain/lms/catalog').then((m) => ({ default: m.LearningCatalog })))
const CreateCoursePage = createLazyComponent(() => import('@/domain/lms/course-builder/create-course-page').then((m) => ({ default: m.CreateCoursePage })))
const LearningAssignments = createLazyComponent(() => import('@/domain/lms/assignments').then((m) => ({ default: m.LearningAssignments })))
const SimulationLearning = createLazyComponent(() => import('@/domain/lms/simulations').then((m) => ({ default: m.SimulationLearning })))
const LearningDeliveryWorkspace = createLazyComponent(() => import('@/domain/lms/delivery').then((m) => ({ default: m.LearningDeliveryWorkspace })))
const SessionsCalendar = createLazyComponent(() => import('@/domain/lms/sessions').then((m) => ({ default: m.SessionsCalendar })))
const CertificationsRecords = createLazyComponent(() => import('@/domain/lms/records').then((m) => ({ default: m.CertificationsRecords })))
const LmsGovernance = createLazyComponent(() => import('@/domain/lms/governance').then((m) => ({ default: m.LmsGovernance })))
const TeamLearning = createLazyComponent(() => import('@/domain/lms/team').then((m) => ({ default: m.TeamLearning })))

// Competency Assessments (/module/lms/assessments), My Competency Assessment (/module/lms/learning/my-assessment) and Gap Inbox (/module/lms/training-and-records/capability-gap-inbox) now hang
// under Capability Intelligence (module 2) and open from content-map-m2.ts; the addresses are unchanged. Their copies were kept here until the move was made on every database (done 2026-12-14).
// accessLink is the stable tblmenumaster_g2g column (LMS, module id 4);
// submenuId is kept as a fallback.
export const M4_CONTENT: ContentRoute[] = [
  { accessLink: '/module/lms/learning/learning-dashboard', submenuId: '80', component: LmsDashboard }, // Learning Dashboard
  { accessLink: '/module/lms/learning/learning-catalog', submenuId: '182', component: LearningCatalog }, // Learning Catalog
  { accessLink: '/module/lms/learning/my-learning', submenuId: '209', component: LearningDeliveryWorkspace }, // My Learning
  // Simulation Learning — no submenuId on purpose: the tblmenumaster_g2g row is created by hp_erp's
  // 2026_12_03_090100 migration and its id differs between hosts, so it is matched by access_link only.
  { accessLink: '/module/lms/simulation-learning', component: SimulationLearning }, // Simulation Learning
  // Team Learning > Team Progress — no submenuId on purpose: the row is created by hp_erp's lms:restructure-sidebar command and its id differs between hosts, so it is
  // matched by access_link only. The Team Learning group row that holds it (/module/lms/team-learning) has no screen of its own.
  { accessLink: '/module/lms/team-learning/team-progress', component: TeamLearning }, // Team Learning > Team Progress
  { accessLink: '/module/lms/administration/course-builder', submenuId: '84', component: CreateCoursePage }, // Course Builder
  { accessLink: '/module/lms/training-and-records/assignments', submenuId: '81', component: LearningAssignments }, // Assignments
  { accessLink: '/module/lms/training-and-records/sessions-and-calendar', submenuId: '82', component: SessionsCalendar }, // Sessions & Calendar
  { accessLink: '/module/lms/training-and-records/certifications-and-records', submenuId: '83', component: CertificationsRecords }, // Certifications & Records
  { accessLink: '/module/lms/administration/administration-and-governance', submenuId: '85', component: LmsGovernance }, // Administration & Governance
]
