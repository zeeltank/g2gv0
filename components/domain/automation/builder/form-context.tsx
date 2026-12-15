'use client'

/**
 * What every part of the form shares: the registry, the draft and how to change it, the sentences about its fields, the answer from "Try it" and the lists the pickers use.
 * Held in one context so a section never has to be handed a dozen props to pass on, and so every control asks for its sentence the same way (`problemOf`).
 */
import { createContext, useContext } from 'react'
import type { AutomationRegistry, AutomationScopeType } from '@/lib/platform/automations'
import type { BuilderDefaults, BuilderDraft } from '@/lib/automation/builder/draft'
import type { ProblemView } from './fields'
import type { LookupsState } from './use-builder-data'
import type { PreviewView } from './use-preview'

export interface FormState {
  registry: AutomationRegistry
  draft: BuilderDraft
  /** Changes the draft. Everything that edits the form goes through this. */
  update: (change: (draft: BuilderDraft) => BuilderDraft) => void
  /** The sentence for a field, as it should be shown right now, or null. */
  problemOf: (key: string) => ProblemView | null
  /** Every sentence about the form, by key, as `problemOf` reads them. */
  problems: Readonly<Record<string, string>>
  /** Sends the keyboard to the control a sentence is about. */
  focusProblem: (key: string) => void
  /** Steps were moved or removed: the sentences filed under their places move with them. */
  stepsMoved: (map: (index: number) => number | null) => void
  preview: PreviewView
  retryPreview: () => void
  lookups: LookupsState
  /** A person is looking at a workflow they may not change. */
  readOnly: boolean
  /** An existing workflow is being changed (its scope is then fixed). */
  editing: boolean
  /** The words for the scope of an existing workflow ("Department: Finance"), from the server. */
  scopeLabel: string
  /** The workflow exists (it was stored before, or this builder has already made it): who it is for cannot be changed, because the server ignores the scope on a change. */
  scopeMade: boolean
  /** The scope cannot be changed here: the workflow exists, or the host screen decided it. */
  scopeLocked: boolean
  allowedScopes: readonly AutomationScopeType[] | undefined
  defaults: BuilderDefaults | undefined
  /** The person "Try it" pretends an event is about. */
  sampleUserId: number | null
  setSampleUserId: (id: number | null) => void
}

const FormContext = createContext<FormState | null>(null)

export const FormProvider = FormContext.Provider

export function useForm(): FormState {
  const state = useContext(FormContext)
  if (state === null) throw new Error('The builder form was used outside its provider.')

  return state
}
