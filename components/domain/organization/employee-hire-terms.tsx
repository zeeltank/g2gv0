'use client'

import { useEffect, useId, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/use-auth'
import { cn } from '@/lib/utils'
import { hireTermsView, PAY_HEADS_SENTENCE, PAY_HEADS_SENTENCE_ON_PAGE, type HireTermsView } from '@/lib/organization/employee-hire-terms'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import { isHrAdmin } from '@/types/role'

const TITLE = 'Hired on an offer'
const PURPOSE = 'Employment type and CTC were recorded when the offer was accepted; designation and grade are what the person holds now. Only HR can see this.'

/**
 * What a person was hired on, for HR: the employment type, the designation and the grade the offer carried, the CTC of the offer, and one sentence when payroll has no pay heads for
 * the person yet (talent finish run, decision D6). Read only: it changes nothing, in the Directory or in payroll.
 *
 * It draws NOTHING (no heading, no empty box, no error) when the viewer is not HR (the server would refuse the read, so it is not even asked), when the read fails for any reason
 * (a 403, a 404 or a server error), and when the person was not hired through an offer or the answer holds nothing to say. The amount is never written to a log.
 *
 * Where it sits: under the work facts of the employee drawer (plain), and above the grid of Payroll > Salary Structure when one employee is chosen (`framed`, as a card).
 */
export function EmployeeHireTerms({ employeeId, name, framed = false, onSalaryPage = false }: {
  employeeId: number | string
  /** Whose terms these are, where the screen around the panel does not already say so. */
  name?: string
  /** Drawn as a card, like its neighbours on a page, instead of a plain part of a drawer. */
  framed?: boolean
  /** The panel sits on Payroll > Salary Structure itself: the pay-heads sentence points at the grid below instead of at the page the person is already on. */
  onSalaryPage?: boolean
}) {
  const { user } = useAuth()
  const allowed = isHrAdmin(user?.role)
  const id = Number(employeeId)
  const headingId = useId()

  // The answer is kept with the person it was read for, so a new person is never shown the last one's terms while theirs is on its way (or never comes).
  const [read, setRead] = useState<{ id: number; view: HireTermsView | null } | null>(null)

  useEffect(() => {
    if (!allowed || !Number.isInteger(id) || id <= 0) return
    let live = true
    employeeDirectoryService.hireTerms(id).then(
      (answer) => { if (live) setRead({ id, view: hireTermsView(answer?.data) }) },
      // A 403, a 404 or a failed request all mean the same here: nothing to show, and nothing to say about it.
      () => undefined,
    )
    return () => { live = false }
  }, [allowed, id])

  const view = allowed && read?.id === id ? read.view : null
  if (!view) return null

  const body = (
    <div className="space-y-4">
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {view.lines.map((line) => (
          <div key={line.key} className={cn('min-w-0', line.key === 'ctc' && 'sm:col-span-2')}>
            <dt className="text-sm text-muted-foreground">{line.label}</dt>
            <dd className="text-sm text-foreground">
              <span className="block break-words">{line.value}</span>
              {line.asWritten && <span className="block text-xs text-muted-foreground">As the offer wrote it</span>}
            </dd>
          </div>
        ))}
      </dl>
      {view.payHeadsMissing && <p className="text-sm text-foreground">{onSalaryPage ? PAY_HEADS_SENTENCE_ON_PAGE : PAY_HEADS_SENTENCE}</p>}
    </div>
  )

  if (framed) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">{TITLE}</CardTitle>
          <CardDescription className="text-xs sm:text-sm">{name ? `${name}. ${PURPOSE}` : PURPOSE}</CardDescription>
        </CardHeader>
        <CardContent>{body}</CardContent>
      </Card>
    )
  }

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <header className="space-y-1">
        <h3 id={headingId} className="text-base font-medium text-foreground">{TITLE}</h3>
        <p className="text-sm text-muted-foreground">{PURPOSE}</p>
      </header>
      {body}
    </section>
  )
}
