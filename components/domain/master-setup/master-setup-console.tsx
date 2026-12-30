'use client'

/**
 * Master setup: the console. The list of areas, and the screen of one.
 *
 * ONE console serves the central page and every module's own page (`?module=hrms`), and the "Leave policy" tab inside Leave Configuration mounts it with `areaKey="leave.policy"`
 * and no way back: the same component on the same server records. Which screen an area opens is the area's KIND (policy-kind.ts); the table below is the console's list of kinds,
 * so the next versioned area is one entry here and a form, not a new screen.
 */

import type { ReactElement } from 'react'
import { masterSetupClient, type MasterSetupClient } from '@/hooks/use-master-setup'
import { COPY } from './copy'
import { AreaList } from './area-list'
import { capabilityScaleKind } from './capability-scale-form'
import { credentialRemindersKind } from './credential-reminders-form'
import { dealOutcomesKind } from './deal-outcomes-form'
import { designationGradesKind } from './designation-grades-form'
import { documentNumbersKind } from './document-numbers-form'
import { documentRetentionKind } from './document-retention-form'
import { hiringStagesKind } from './hiring-stages-form'
import { interviewRulesKind } from './interview-rules-form'
import { leavePolicyKind } from './leave-policy-form'
import { leavingRulesKind } from './leaving-rules-form'
import { lossReasonsKind } from './loss-reasons-form'
import { outreachLimitsKind } from './outreach-limits-form'
import { PolicyAreaScreen, type PolicyAreaScreenProps } from './policy-area-screen'
import type { PolicyKind } from './policy-kind'
import { probationNoticeKind } from './probation-notice-form'
import { ratingScaleKind } from './rating-scale-form'
import { salesTermsKind } from './sales-terms-form'
import { taskSlaKind } from './task-sla-form'

type Opener = (props: Omit<PolicyAreaScreenProps<unknown>, 'kind'>) => ReactElement

function opener<P>(kind: PolicyKind<P>): Opener {
  return function OpenArea(props) {
    return <PolicyAreaScreen<P> {...props} kind={kind} />
  }
}

/** The areas this console can open, by the key the server gives them. */
const OPENERS: Readonly<Record<string, Opener>> = {
  'leave.policy': opener(leavePolicyKind),
  'people.probation_notice': opener(probationNoticeKind),
  'people.leaving_rules': opener(leavingRulesKind),
  'task.priority_sla': opener(taskSlaKind),
  'capability.scale': opener(capabilityScaleKind),
  'performance.rating_scale': opener(ratingScaleKind),
  'capability.credential_reminders': opener(credentialRemindersKind),
  'talent.hiring_stages': opener(hiringStagesKind),
  'talent.interview_rules': opener(interviewRulesKind),
  'crm.outreach_limits': opener(outreachLimitsKind),
  'crm.document_numbers': opener(documentNumbersKind),
  'crm.sales_terms': opener(salesTermsKind),
  'crm.loss_reasons': opener(lossReasonsKind),
  'crm.deal_outcomes': opener(dealOutcomesKind),
  'org.grades': opener(designationGradesKind),
  'documents.retention': opener(documentRetentionKind),
}

export interface MasterSetupConsoleProps {
  /** The module a page pins (`?module=hrms`): the list is that module's alone. */
  moduleKey?: string | null
  /** The area to open (`?area=leave.policy`), or null for the list. */
  areaKey?: string | null
  /** Called with the area to show (or null for the list). Without it the console has no way back: it is a tab of another page. */
  onOpenArea?: (areaKey: string | null) => void
  /** Called whenever the open area starts or stops holding changes that are not saved. */
  onDirtyChange?: (dirty: boolean) => void
  /** Another client, for a test. */
  client?: MasterSetupClient
  /** How long after the last change the server is asked what it does. 400 ms on screen. */
  previewDelayMs?: number
}

export function MasterSetupConsole({ moduleKey = null, areaKey = null, onOpenArea, onDirtyChange, client = masterSetupClient, previewDelayMs }: MasterSetupConsoleProps) {
  if (areaKey) {
    const Open = OPENERS[areaKey]

    if (!Open) {
      return (
        <div className="space-y-3">
          <p className="text-sm text-foreground">{COPY.noScreen}</p>
          {onOpenArea && (
            <button
              type="button"
              onClick={() => onOpenArea(null)}
              className="inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
            >
              {COPY.backToList}
            </button>
          )}
        </div>
      )
    }

    return <Open key={areaKey} client={client} areaKey={areaKey} onBack={onOpenArea ? () => onOpenArea(null) : undefined} onDirtyChange={onDirtyChange} previewDelayMs={previewDelayMs} />
  }

  return <AreaList client={client} moduleKey={moduleKey} onOpen={(key) => onOpenArea?.(key)} />
}
