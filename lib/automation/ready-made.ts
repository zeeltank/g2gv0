/**
 * Ready-made workflows an administrator can switch on for the whole organisation in one click, and the one plain sentence that says who they reach.
 *
 * A ready-made workflow is a complete, valid document (the server's `Templates`), so switching one on is what the builder does when a person picks it, saves and switches on: the
 * SAME functions make the request (`draftFromTemplate`, `draftToCreate`), so a one-click workflow and a built one cannot differ. Only the templates for "the whole organisation"
 * are offered here: a department or role template needs a department or role chosen, and a personal one is not for the company; both stay in the builder.
 *
 * "Who it reaches" is read from the steps themselves (`notify` and `create_task` name who they reach), never written by hand beside the template, so the sentence cannot say
 * something the workflow does not do.
 *
 * Pure. Tested in lib/automation/ready-made.test.ts.
 */

import type { AutomationInput, AutomationRegistry, RegistryTemplate } from '@/lib/platform/automations'
import { draftFromTemplate, draftToCreate, type DraftContext } from './builder/draft'
import { joinWithAnd, roleLabel } from './builder/labels'
import { usableTemplates } from './builder/offers'
import { parseTarget } from './builder/targets'

/** The ready-made workflows this person may switch on for the whole organisation. */
export function readyMadeTemplates(registry: AutomationRegistry): RegistryTemplate[] {
  return usableTemplates(registry, undefined, 'tenant')
}

/** The request that makes the workflow, exactly as the builder would make it from this template. */
export function switchOnRequest(template: RegistryTemplate, ctx: DraftContext): AutomationInput {
  return draftToCreate(draftFromTemplate(template, ctx), ctx.registry)
}

/** Who a step reaches, as it reads in the middle of a sentence. Null for a word nobody has given a phrase to: the sentence then leaves it out rather than guess. */
function whoPhrase(to: unknown): string | null {
  if (typeof to !== 'string') return null
  const { word, param } = parseTarget(to)
  switch (word) {
    case 'owner': return 'you'
    case 'subject': return 'the person it is about'
    // Most organisations have recorded no reporting manager for most people (live, 30 Dec 2026: 18 of 26 organisations for nobody at all), so the sentence says "when one is recorded" rather than promise a notice that cannot be sent.
    case 'subject_manager': return 'their manager (when one is recorded)'
    case 'subject_department_head': return 'their department head (when one is recorded)'
    case 'team': return 'your team'
    case 'department': return 'everyone in the department'
    case 'role': return param === '' ? null : `people with the ${roleLabel(param)} role`
    default: return null
  }
}

const unique = (items: string[]): string[] => [...new Set(items)]

/** "Tells their manager (when one is recorded). Gives a task to people with the HR manager role." Empty when no step names who it reaches. */
export function reachSentence(template: RegistryTemplate): string {
  const steps = Array.isArray(template.definition?.steps) ? template.definition.steps : []
  const told: string[] = []
  const tasks: string[] = []
  for (const step of steps) {
    const who = whoPhrase(step.params?.to)
    if (who === null) continue
    if (step.type === 'notify') told.push(who)
    else if (step.type === 'create_task') tasks.push(who)
  }
  const parts: string[] = []
  if (told.length > 0) parts.push(`Tells ${joinWithAnd(unique(told))}.`)
  if (tasks.length > 0) parts.push(`Gives a task to ${joinWithAnd(unique(tasks))}.`)

  return parts.join(' ')
}
