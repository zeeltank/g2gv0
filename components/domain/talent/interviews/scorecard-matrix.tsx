'use client'

/**
 * THE SCORECARD MATRIX: every interviewer's submitted scorecard side by side (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4).
 *
 * Criteria run DOWN the side and interviewers ACROSS the top, then the overall recommendation, the comment, the strengths and the concerns. It is the HR debrief of one interview, so it holds
 * what only HR may read, and is drawn only from what the server sent: a scorecard that is still a draft is a column that says "Draft saved" and holds no words (the server never sends them), a
 * person who has not submitted is a column that says so, and a scorecard a person amended says "Edited".
 *
 * Nothing is shown by colour alone: every state is a word. The table scrolls sideways inside its own box on a narrow screen, so the page itself never does.
 */

import * as React from 'react'

import type { DebriefParticipant, DebriefScorecard, ScaleWord } from '@/types/my-interviews'
import { feedbackStateWords, levelWords, recommendationWords } from './scorecard-format'

export interface ScorecardMatrixProps {
  participants: DebriefParticipant[]
  scorecards: DebriefScorecard[]
  criteria: Array<{ key: string; name: string; required_level: number | null }>
  scale: ScaleWord[]
}

/** What the heading of a column says under the name: the state of that person's scorecard, in words. */
function columnState(person: DebriefParticipant, card: DebriefScorecard | undefined): string {
  if (card?.status === 'submitted') return card.edited ? 'Submitted, edited' : 'Submitted'
  if (card?.status === 'draft' || person.scorecard === 'draft') return 'Draft saved'
  return feedbackStateWords(person.feedback_state, person.overdue)
}

export function ScorecardMatrix({ participants, scorecards, criteria, scale }: ScorecardMatrixProps) {
  // a person who was taken off the panel and wrote nothing has no column; one who wrote something keeps theirs
  const byPerson = new Map(scorecards.map((card) => [card.participant_id, card]))
  const columns = participants.filter((person) => person.state !== 'removed' || byPerson.has(person.id))

  if (columns.length === 0) {
    return <p className="text-sm text-muted-foreground">Nobody is on this interview yet, so there are no scorecards to compare.</p>
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border" data-testid="scorecard-matrix">
      <table className="w-full min-w-[32rem] border-collapse text-sm text-foreground">
        <caption className="sr-only">Scorecards of the interviewers, side by side</caption>
        <thead>
          <tr className="border-b border-border bg-muted/40 text-left">
            <th scope="col" className="p-3 font-medium text-muted-foreground">Criterion</th>
            {columns.map((person) => (
              <th key={person.id} scope="col" className="p-3 align-top font-medium">
                <span className="block">{person.name}</span>
                <span className="block text-xs font-normal text-muted-foreground">{columnState(person, byPerson.get(person.id))}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {criteria.map((criterion) => (
            <tr key={criterion.key} className="border-b border-border align-top">
              <th scope="row" className="p-3 text-left font-normal">
                <span className="block">{criterion.name}</span>
                {criterion.required_level !== null ? <span className="block text-xs text-muted-foreground">Role asks for level {criterion.required_level}</span> : null}
              </th>
              {columns.map((person) => {
                const rating = byPerson.get(person.id)?.criteria?.find((item) => item.key === criterion.key)
                return (
                  <td key={person.id} className="p-3">
                    {rating ? (
                      <>
                        <span className="block">{rating.level === null ? 'Not assessed' : `${rating.level}. ${rating.level_word ?? levelWords(rating.level, scale)}`}</span>
                        {rating.note ? <span className="block text-xs text-muted-foreground">{rating.note}</span> : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">No scorecard</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
          <tr className="border-b border-border align-top">
            <th scope="row" className="p-3 text-left font-medium">Overall</th>
            {columns.map((person) => {
              const card = byPerson.get(person.id)
              return <td key={person.id} className="p-3 font-medium">{card?.status === 'submitted' ? recommendationWords(card.recommendation ?? null, card.recommendation_label) : <span className="font-normal text-muted-foreground">No scorecard</span>}</td>
            })}
          </tr>
          {([['Comment', 'comments'], ['Strengths', 'strengths'], ['Concerns', 'concerns']] as const).map(([label, field]) => (
            <tr key={field} className="border-b border-border align-top last:border-b-0">
              <th scope="row" className="p-3 text-left font-normal">{label}</th>
              {columns.map((person) => {
                const card = byPerson.get(person.id)
                const words = card?.status === 'submitted' ? (card[field] ?? '') : ''
                return <td key={person.id} className="whitespace-pre-line p-3">{words !== '' ? words : <span className="text-muted-foreground">{card?.status === 'submitted' ? 'Nothing written' : '-'}</span>}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
