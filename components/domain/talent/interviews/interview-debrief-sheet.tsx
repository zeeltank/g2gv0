'use client'

/**
 * The HR debrief of one interview, in a side sheet (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4). Opened from the Interviews tab's row menu, "Open brief and scorecards".
 *
 * It holds nothing of its own: it is the sheet around InterviewDebriefPanel, mounted by interview so a different interview is a different load. A sheet opened from state has no trigger, so
 * the caller gives focus back with `onCloseAutoFocus` (hooks/use-return-focus.ts).
 */

import * as React from 'react'

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { InterviewDebriefPanel } from './interview-debrief'

export function InterviewDebriefSheet({ interviewId, onClose, onCloseAutoFocus }: { interviewId: number | null; onClose: () => void; onCloseAutoFocus?: (event: Event) => void }) {
  return (
    <Sheet open={interviewId !== null} onOpenChange={(next) => { if (!next) onClose() }}>
      <SheetContent side="right" className="flex h-full w-full flex-col overflow-hidden p-0 sm:max-w-3xl" onCloseAutoFocus={onCloseAutoFocus}>
        <SheetHeader className="border-b p-6 pr-12">
          <SheetTitle>Brief and scorecards</SheetTitle>
          <SheetDescription>What the candidate has done, who is on the interview and what each interviewer wrote.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-6">{interviewId !== null ? <InterviewDebriefPanel key={interviewId} interviewId={interviewId} /> : null}</div>
      </SheetContent>
    </Sheet>
  )
}
