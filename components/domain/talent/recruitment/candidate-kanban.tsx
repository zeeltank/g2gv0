'use client'

import React from 'react'
import { Star, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Candidate, CandidateStage } from './recruitment-data'
import { CandidateTags } from './bulk-tag-chips'

interface CandidateCardProps {
  candidate: Candidate
  onClick: (candidate: Candidate) => void
}

export function CandidateCard({ candidate, onClick }: CandidateCardProps) {
  return (
    <div
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/recruitment-candidate-id', candidate.id)
      }}
      onClick={() => onClick(candidate)}
      className="group flex flex-col gap-2 rounded-lg border border-border/60 bg-card p-3 shadow-sm cursor-pointer transition-all duration-200 hover:shadow-md hover:border-primary/30 hover:-translate-y-0.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-sm font-semibold text-foreground truncate">{candidate.name}</span>
          <span className="text-xs text-muted-foreground truncate">{candidate.role}</span>
        </div>
        {/*
          * The "..." button that used to sit here had exactly one statement in
          * its handler - e.stopPropagation() - and no menu behind it: no
          * dropdown was imported into this file, and none was ever written.
          *
          * It was worse than inert. It appeared on hover, looked like the way
          * to act on a candidate, and SWALLOWED the click that would otherwise
          * have opened them, because the card's own onClick is what opens the
          * detail panel. Removed rather than disabled: the card is already
          * clickable, so there is no action a menu would carry that is not
          * already one click away.
          */}
        <div className="flex items-center gap-1 shrink-0">
          {candidate.starred && <Star className="size-3.5 text-warning fill-warning" />}
        </div>
      </div>
      {/* Who the candidate was assigned to and what they are tagged with (Assign Recruiter and Add Tag on the table); nothing is drawn for either when there is none. */}
      {candidate.recruiterName && <span className="truncate text-[11px] text-muted-foreground">{`Recruiter: ${candidate.recruiterName}`}</span>}
      <CandidateTags tags={candidate.tags} max={2} dashWhenEmpty={false} />
      <span className="text-[11px] text-muted-foreground">{candidate.appliedOn}</span>
    </div>
  )
}

interface KanbanColumnProps {
  stage: { id: CandidateStage; label: string; color: string }
  candidates: Candidate[]
  count: number
  onCandidateClick: (candidate: Candidate) => void
  onCandidateApply: () => void
  onCandidateMove: (candidateId: string, stage: CandidateStage) => void
}

export function KanbanColumn({ stage, candidates, count, onCandidateClick, onCandidateApply, onCandidateMove }: KanbanColumnProps) {
  return (
    <div
      className="flex flex-col min-w-[200px] w-[200px] shrink-0"
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
      }}
      onDrop={(event) => {
        event.preventDefault()
        const candidateId = event.dataTransfer.getData('text/recruitment-candidate-id')
        if (candidateId) onCandidateMove(candidateId, stage.id)
      }}
    >
      {/* Column header */}
      <div className="flex items-center gap-2 mb-3 px-1">
        <div className={cn('size-2 rounded-full', stage.color.replace('/20', '').replace('/30', ''))} />
        <span className="text-sm font-semibold text-foreground">{stage.label}</span>
        <span className="text-xs font-bold text-muted-foreground ml-auto tabular-nums">{count}</span>
      </div>
      {/* Column body */}
      <div className="flex flex-col gap-2 flex-1 overflow-y-auto max-h-[400px] pr-1 scrollbar-thin">
        {candidates.map((candidate) => (
          <CandidateCard
            key={candidate.id}
            candidate={candidate}
            onClick={onCandidateClick}
          />
        ))}
        {candidates.length === 0 && (
          <div className="flex items-center justify-center h-20 rounded-lg border border-dashed border-border/60 text-xs text-muted-foreground">
            No candidates
          </div>
        )}
      </div>
      {/* Candidate application entry point */}
      {/* <Button onClick={onCandidateApply} variant="ghost" size="sm" className="flex items-center gap-1.5 mt-2 px-2 py-1.5 text-xs text-muted-foreground font-medium hover:text-primary hover:bg-primary/5 h-auto">
        <Plus className="size-3.5" /> Candidate Apply
      </Button> */}
    </div>
  )
}
