'use client'

import { useAuth } from '@/components/auth/gtg-auth'
import { HrDashboard } from './hr/hr-dashboard'
import { MeDashboard } from './me/me-dashboard'
import { NextStepsPanel } from '@/components/domain/onboarding/next-steps-panel'
import { NeedsYourAttention } from '@/components/domain/intelligence/needs-your-attention'
import { showsAttentionCard } from '@/lib/intelligence-center/attention'
import { isHrAdmin } from '@/types/role'

/**
 * THE HOME DASHBOARD — a role switch, and nothing else.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT THIS FILE USED TO BE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * 537 lines in which every number was a module-level literal: "12,548
 * employees", "Engineering 3245", a six-month attendance chart, a hiring
 * funnel, five invented "AI Insights" sentences. It rendered identically for
 * every role, so an employee saw fabricated organisation-wide figures — and an
 * organisation with nineteen people was told it had twelve thousand.
 *
 * The original is kept in the scratchpad as REFERENCE-static-main-dashboard.tsx
 * only as a layout reference for the remaining batches.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * WHY THE SWITCH IS HERE AND THE SECURITY IS NOT
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `user.role` is derived by mapProfileNameToRole(), a substring match on a
 * tenant-editable profile NAME. That is fine for deciding which component to
 * render — a presentation choice — and unfit as a security boundary.
 *
 * The boundary is the 403 from `profile:admin,hr`, which resolves role_key from
 * the TOKEN OWNER. If a profile named "Deparment Administrator" trips the
 * substring test, this renders the HR shell, the API refuses it, and
 * HrDashboard shows the permission message. That is the correct failure: the
 * frontend can be wrong about what to show, never about what it may fetch.
 */
export function MainDashboard() {
  const { user } = useAuth()
  const role = user?.role

  /*
   * GUIDANCE SITS ABOVE THE SWITCH, not inside either branch.
   *
   * All nine roles get an answer, and which one they get is decided by the
   * SERVER from the token's owner - not by `user.role`, which is a substring
   * match on a tenant-editable profile name and is unfit to decide what a person
   * is told to do. The panel renders nothing at all when there is nothing
   * outstanding, so this adds no chrome to a finished organisation's dashboard.
   *
   * "Needs your attention" sits there too, for the same reason: which findings a person is shown (their team's, their department's, the organisation's) is decided by the SERVER from the
   * token's owner, not by `user.role`. It loads on its own, renders nothing when there is nothing for this person (or Intelligence is not open to them), and is mounted once, for every role
   * except the plain employee, who has no management view and would only pay a call (the service allows 30 a minute for each office address) for a card that draws nothing for them. That
   * is a presentation choice only (showsAttentionCard), not the boundary. The employee keeps the personal Intelligence widget on their own dashboard, which the other roles do not draw.
   */
  return (
    <>
      <NextStepsPanel />
      {showsAttentionCard(role) && <NeedsYourAttention />}
      {/*
        EVERY OTHER ROLE gets their own dashboard: their tasks, their capability
        against their job role, how their role's work is classified, their learning
        and their HR record. It replaces the placeholder that used to stand here.

        NOTHING ON IT IS ORGANISATION-WIDE, and that is not a restriction imposed on
        this component — /api/dashboard/me/* accepts no subject at all, so there is
        no id on this screen that could ask for anybody else's figures. An admin
        landing here by a misread of `user.role` sees their OWN data, which is a
        correct answer rather than a 403.
      */}
      {isHrAdmin(role) ? <HrDashboard /> : <MeDashboard />}
    </>
  )
}
