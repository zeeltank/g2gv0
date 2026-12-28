import { createLazyComponent, type ContentRoute } from './use-content-map-utils'

const TalentDashboard = createLazyComponent(() => import('@/domain/talent/dashboard').then((m) => ({ default: m.TalentDashboard })))
const RecruitmentCenter = createLazyComponent(() => import('@/domain/talent/recruitment').then((m) => ({ default: m.RecruitmentCenter })))
const OnboardingCenter = createLazyComponent(() => import('@/domain/talent/onboarding').then((m) => ({ default: m.OnboardingCenter })))
const PerformanceCenter = createLazyComponent(() => import('@/domain/talent/performance').then((m) => ({ default: m.PerformanceCenter })))
const MobilityCenter = createLazyComponent(() => import('@/domain/talent/mobility-succession').then((m) => ({ default: m.MobilityCenter })))
const OffboardingCenter = createLazyComponent(() => import('@/domain/talent/offboarding').then((m) => ({ default: m.OffboardingCenter })))
const AdminCenter = createLazyComponent(() => import('@/domain/talent/administration').then((m) => ({ default: m.AdminCenter })))
const MyInterviews = createLazyComponent(() => import('@/domain/talent/interviews').then((m) => ({ default: m.MyInterviews })))

// The capability screens that used to be listed here (Employee Profiles, Development & Career Paths, Certifications, My Certifications, My Capability, Capability Progress) now hang under
// Capability Intelligence (module 2), so the shell reads them from content-map-m2.ts: the content map is keyed by the module of the sidebar ROW, not by the address. Their addresses
// are unchanged (a URL is an identifier, not a statement of ownership), and the same entries were kept in this file until the move was made on every database (done 2026-12-14).

// accessLink is the stable tblmenumaster_g2g column (Talent Management,
// module id 3, menu-level rows); menuId is kept as a fallback.
export const M3_CONTENT: ContentRoute[] = [
  { accessLink: '/module/talent-management/talent-dashboard', menuId: '46', component: TalentDashboard }, // Talent Dashboard
  { accessLink: '/module/talent-management/recruitment', menuId: '47', component: RecruitmentCenter }, // Recruitment
  { accessLink: '/module/talent-management/onboarding', menuId: '48', component: OnboardingCenter }, // Onboarding
  { accessLink: '/module/talent-management/performance-reviews-and-appraisals', menuId: '49', component: PerformanceCenter }, // Performance Reviews & Appraisals
 { accessLink: '/module/talent-management/compensation', menuId: '50', component: PerformanceCenter }, // Compensation
  { accessLink: '/module/talent-management/mobility-and-succession', menuId: '52', component: MobilityCenter }, // Mobility & Succession
  { accessLink: '/module/talent-management/offboarding', menuId: '171', component: OffboardingCenter }, // Offboarding
  { accessLink: '/module/talent-management/administration', menuId: '178', component: AdminCenter }, // Administration
  // My Interviews (the interviews an employee is on, read-only). Bound by its link only: the menu row's id is made by a data migration and differs between hosts, so there is no menuId to name.
  { accessLink: '/module/talent-management/my-interviews', component: MyInterviews }, // My Interviews
]
