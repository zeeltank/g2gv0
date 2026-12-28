'use client'

import { useMemo } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAccessDenied, isOpenJobPosting, recruitmentService } from '@/services/talent/recruitment'
import { DEFAULT_STAGE_LABELS, STAGE_OF_KEY, stageLabelsOf, type Candidate, type Interview, type JobOpening, type Offer, type Requisition } from '@/components/domain/talent/recruitment/recruitment-data'
import { stageOfStatus, type HiringStageEntry } from '@/lib/master-setup/hiring-stages'
import {
  UNKNOWN, buildPeopleById, parseIdList, personDisplayName, resolvePerson, type PeopleById,
} from '@/components/domain/talent/recruitment/recruitment-format'
import { normalisePriority } from '@/lib/recruitment-vocabulary'
import type { CandidateKanbanApi, CandidateKanbanResponse, InterviewApi, JobApplicationApi, JobPostingApi, RequisitionApi, TalentOfferApi } from '@/types/recruitment'
import type { TeamOverviewApi } from '@/types/recruitment'

/** One shared empty lookup, so the "nobody loaded yet" value is the same object on every render. */
const NO_PEOPLE: PeopleById = {}

/**
 * What the candidate list says about consent (finish run D7, 24 Dec 2026). READ ONLY: nothing here writes, defaults or assumes a consent.
 *
 * `known` is true when the server answers for consent at all: its answer carries the `summary`, or a row carries `consent_status`. A server that does not know it yet leaves both out,
 * `known` is false, and the screen draws no Consent filter and no line about it. `notRecorded` is the number of PEOPLE with no consent on file when the summary has that figure (a
 * candidate with three applications counts once, which is what "216 legacy candidates" means); else the number of rows the summary counts; else the rows that say so themselves.
 */
export interface ConsentFacts {
  known: boolean
  notRecorded: number
}

const NO_CONSENT_FACTS: ConsentFacts = { known: false, notRecorded: 0 }

function countOf(value: unknown): number | null {
  const count = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(count) && count >= 0 ? Math.floor(count) : null
}

export function readConsent(answer: Pick<CandidateKanbanResponse, 'data' | 'summary'> | null | undefined): ConsentFacts {
  const rows = Array.isArray(answer?.data) ? answer.data : []
  const summary = answer?.summary && typeof answer.summary === 'object' ? answer.summary : null
  const rowsSay = rows.some((row) => row?.consent_status === 'recorded' || row?.consent_status === 'not_recorded')
  if (!summary && !rowsSay) return NO_CONSENT_FACTS
  const notRecorded = countOf(summary?.consent_not_recorded_people)
    ?? countOf(summary?.consent_not_recorded_count)
    ?? rows.filter((row) => row?.consent_status === 'not_recorded').length
  return { known: true, notRecorded }
}

/**
 * What an application row says about who is assigned to it and what it is tagged with (hp_erp Docs/talent-management/BULK-ACTIONS-CONTRACT.md).
 *
 * `known` is true when a row carries a `recruiter_id` KEY, even a null one: the server has the column, and null means nobody is assigned. A server that has not
 * been given the column leaves the key out, `known` is false, and the screen keeps its older guess (the job's creator) for the recruiter it prints. A missing
 * `tags` is an empty list, never a crash.
 */
export interface Assignment {
  known: boolean
  recruiterId: string | null
  recruiterName: string | null
  tags: string[]
}

function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const item of value) {
    const tag = typeof item === 'string' ? item.trim() : ''
    if (tag === '' || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    tags.push(tag)
  }
  return tags
}

/** Reads the assignment from the first row that has the field: the application list first, then the kanban row. */
export function readAssignment(...rows: Array<object | null | undefined>): Assignment {
  const withRecruiter = rows.find((row) => row != null && 'recruiter_id' in row) as Record<string, unknown> | undefined
  const withTags = rows.find((row) => row != null && 'tags' in row) as Record<string, unknown> | undefined
  const rawId = withRecruiter?.recruiter_id
  const recruiterId = rawId === null || rawId === undefined || rawId === '' || Number(rawId) === 0 ? null : String(rawId)
  const rawName = withRecruiter?.recruiter_name
  const recruiterName = recruiterId !== null && typeof rawName === 'string' && rawName.trim() !== '' ? rawName.trim() : null
  return { known: withRecruiter !== undefined, recruiterId, recruiterName, tags: tagsOf(withTags?.tags) }
}

/** A candidate row as the screen builds it: the kanban row with the application's fields, and what it says about the assignment. */
type CandidateRow = CandidateKanbanApi & { assignment?: Assignment }

function uniqueById<T extends { id: string | number }>(rows: T[]) {
  return Array.from(new Map(rows.map((row) => [String(row.id), row])).values())
}

function formatDate(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(date)
}

/**
 * The stage a card is in, from its stored status.
 *
 * `stages` is the server's own list of the seven hiring stages (Master setup > Hiring stages): the stage whose `statuses` hold this status is the answer, except that a card that is
 * just applied but has a finished screening is in Screened (the flag every caller already passes). A status the list does not hold, or no list at all (the call failed, or the server
 * does not have it), falls to the rules below, which are what this screen always did: so a failed call changes nothing.
 */
export function candidateStage(status: string, screeningCompleted = false, stages: readonly HiringStageEntry[] | null = null): Candidate['stage'] {
  const listed = stageOfStatus(stages, status)
  if (listed !== null) return listed === 'applied' && screeningCompleted ? 'Screened' : STAGE_OF_KEY[listed]

  const value = (status ?? '').trim().toLowerCase()
  if (value.includes('reject')) return 'Rejected'
  if (value.includes('hire') || value === 'completed') return 'Hired'
  if (value.includes('offer')) return 'Offer'
  if (value.includes('interview')) return 'Interview'
  if (value.includes('assessment')) return 'Assessment'
  if (value.includes('shortlist') || value.includes('under review')) return 'Screened'
  if (screeningCompleted) return 'Screened'
  return 'Applied'
}

function normalizeKanbanStage(application: CandidateKanbanApi, stages: readonly HiringStageEntry[] | null = null): Candidate['stage'] {
  const stage = String(application.stage ?? '').trim().toLowerCase()
  const normalized: Record<string, Candidate['stage']> = {
    applied: 'Applied',
    application: 'Applied',
    screened: 'Screened',
    screening: 'Screened',
    shortlisted: 'Screened',
    assessment: 'Assessment',
    interview: 'Interview',
    interviewed: 'Interview',
    offer: 'Offer',
    offered: 'Offer',
    hired: 'Hired',
  }

  return normalized[stage] ?? candidateStage(
    application.status ?? '',
    Boolean(application.screening_completed),
    stages,
  )
}

function mapKanbanCandidate(application: CandidateRow, stages: readonly HiringStageEntry[] | null = null): Candidate {
  const recruiter = application.recruiter_name?.trim() || '—'
  const candidateName =
    [application.first_name, application.middle_name, application.last_name].filter(Boolean).join(' ').trim()
    || application.name?.trim()
    || application.candidate_name?.replace(/\s+\S+@\S+\.\S+$/, '').trim()
    || 'N/A'
  const jobTitle =
    application.job_title?.trim()
    || application.position?.trim()
    || application.job?.title?.trim()
    || application.job_posting?.title?.trim()
    || 'N/A'
  const appliedOn = application.applied_date || application.created_at
    ? formatDate(application.applied_date ?? application.created_at)
    : '-'

  return {
    id: String(application.candidate_id ?? application.id),
    jobId: application.job_id == null ? (application.position_id == null ? undefined : String(application.position_id)) : String(application.job_id),
    name: candidateName,
    role: jobTitle,
    jobOpening: jobTitle,
    stage: normalizeKanbanStage(application, stages),
    source: application.source ?? '—',
    recruiter,
    recruiterInitials: recruiter === '—' ? '—' : recruiter.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
    location: application.current_location ?? '—',
    experience: application.experience ?? '—',
    noticePeriod: '—',
    expectedCtc: application.expected_salary == null ? '—' : String(application.expected_salary),
    resume: application.resume_path ?? '',
    appliedOn,
    lastUpdated: formatDate(application.updated_at ?? application.created_at),
    starred: false,
    email: application.email,
    phone: application.mobile,
    avatar: application.avatar ?? application.candidate_photo ?? application.photo ?? undefined,
    rating: application.rating ?? undefined,
    skills: application.skills ?? undefined,
    status: application.status,
    department: application.department_name ?? undefined,
    recruiterId: application.assignment?.recruiterId ?? null,
    recruiterName: application.assignment?.recruiterName ?? null,
    tags: application.assignment?.tags ?? [],
    // Only what the server said: a row it said nothing about (or one that came only from the application list) stays null, and is never taken for "recorded".
    consentStatus: application.consent_status === 'recorded' || application.consent_status === 'not_recorded' ? application.consent_status : null,
  }
}

/** `departmentNames` is the organisation's own id -> name list: a posting row that carries only the id must not put the id on screen. */
export function mapJob(job: JobPostingApi, counts: Map<string, number>, departmentNames: Record<string, string> = {}): JobOpening {
  return {
    id: String(job.id),
    title: job.title,
    department: job.department_name || departmentNames[String(job.department_id)] || UNKNOWN,
    location: job.location,
    employmentType: job.employment_type || UNKNOWN,
    status: isOpenJobPosting(job) ? 'Open' : 'Closed',
    applications: counts.get(String(job.id)) ?? 0,
    postedOn: formatDate(job.created_at),
    closingDate: formatDate(job.deadline ?? job.end_date),
  }
}

export function mapOffer(offer: TalentOfferApi, candidates: Map<string, Candidate>, jobs: Map<string, JobPostingApi>, people: PeopleById = {}): Offer {
  const status = (offer.status ?? '').toLowerCase()
  return {
    id: String(offer.id),
    candidateName: offer.candidate_name ?? candidates.get(String(offer.application_id))?.name ?? 'Candidate',
    jobTitle: offer.position ?? jobs.get(String(offer.job_id))?.title ?? 'Position',
    ctc: offer.salary ? String(offer.salary) : '—',
    joiningDate: formatDate(offer.start_date),
    status: status === 'accepted' ? 'Accepted' : status === 'rejected' ? 'Declined' : status === 'sent' ? 'Sent' : status === 'expired' ? 'Expired' : 'Draft',
    // reportmanager is a user id. It is the person the hire will REPORT TO, not
    // whoever approved the offer, and it is shown by name or not at all.
    reportsTo: resolvePerson(offer.reportmanager, people),
    sentOn: formatDate(offer.created_at),
    approval: offer.approval ?? null,
  }
}

export function mapInterview(row: InterviewApi, jobs: Map<string, JobPostingApi>, people: PeopleById = {}): Interview {
  const status = (row.status ?? '').toLowerCase()
  const round = Number(row.round_no)
  return {
    id: String(row.id),
    candidateName: row.candidate_name ?? ([row.first_name, row.last_name].filter(Boolean).join(' ') || 'Candidate'),
    jobTitle: row.title ?? jobs.get(String(row.job_id))?.title ?? 'Position',
    // interviewer_id holds user ids; show the people, and a dash for one we cannot name.
    interviewers: parseIdList(row.interviewer_id).map((id) => resolvePerson(id, people)),
    scheduledAt: [formatDate(row.interview_date), row.time].filter(Boolean).join(', '),
    duration: row.duration ? String(row.duration) : '—',
    location: row.location?.trim() || '—',
    status: status === 'completed' ? 'Completed' : status === 'cancelled' ? 'Cancelled' : 'Scheduled',
    round: Number.isFinite(round) && round > 0 ? round : null,
    cancelReason: status === 'cancelled' ? row.cancel_reason?.trim() || null : null,
    // wave 2: who is on it and where each stands (a tick, a dot, a clock). A server that cannot say sends no list at all, and the row draws the initials as it always did.
    participants: (Array.isArray(row.participants) ? row.participants : []).map((person) => ({ id: Number(person.id), name: String(person.name ?? ''), kind: String(person.kind ?? 'employee'), feedbackState: String(person.feedback_state ?? 'pending'), overdue: person.overdue === true, accessState: typeof person.access_state === 'string' ? person.access_state : null, opened: person.opened === true })),
    scorecards: Array.isArray(row.participants)
      ? {
          submitted: row.participants.filter((person) => person.feedback_state === 'submitted').length,
          total: row.participants.filter((person) => person.feedback_state === 'submitted' || person.feedback_state === 'pending').length,
        }
      : null,
  }
}

/**
 * One row of POST /talent-acquisition/requisitions.
 *
 * The endpoint names the priority `job_level` and the filled count `hires`; this
 * screen read `priority_level` and `filled`, which are not in the reply, so every
 * requisition showed "Medium" and "0/N". The old names stay as a fallback only.
 */
export function mapRequisition(row: RequisitionApi, people: PeopleById = {}): Requisition {
  const status = row.status?.toLowerCase()
  return {
    id: String(row.id),
    title: row.title ?? 'Untitled requisition',
    department: row.department_name ?? row.department ?? '—',
    location: row.location ?? '—',
    headcount: row.positions ?? 0,
    filled: Number(row.hires ?? row.filled ?? 0) || 0,
    status: status === 'active' ? 'Open' : status === 'requested' ? 'Pending' : 'Closed',
    // created_by is a user id, so the creator is shown by name or not at all.
    createdBy: resolvePerson(row.created_by, people),
    createdOn: formatDate(row.created_at),
    priority: normalisePriority(row.job_level ?? row.priority_level) || 'Not set',
    approval: row.approval ?? null,
  }
}

export function useRecruitment() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['recruitment'],
    queryFn: async () => {
      const [jobRows, kanbanResult, applicationRows, recruiterRows, interviewRows, offerRows, teamResult, pendingFeedback, funnelResult, reference, hiringStages] = await Promise.all([
        recruitmentService.getJobs(), recruitmentService.getCandidateKanban(),
        recruitmentService.getApplications(),
        recruitmentService.getInterviewers().catch(() => []),
        recruitmentService.getInterviews(), recruitmentService.getOffers(),
        recruitmentService.getTeamOverview(),
        recruitmentService.getPendingFeedback(),
        recruitmentService.getFunnel(),
        // Names for the user ids on the screen; never blocks it (getReferenceData does not throw).
        recruitmentService.getReferenceData(),
        // The organisation's seven stages (its words, and which stored status is in which). Never blocks the screen: a call that fails is no list, and the screen keeps its own rules and words.
        recruitmentService.getHiringStages().catch(() => null),
      ])
      const uniqueJobRows = uniqueById(jobRows)
      const uniqueInterviewRows = uniqueById(interviewRows)
      const uniqueOfferRows = uniqueById(offerRows)
      const jobsById = new Map(uniqueJobRows.map((job) => [String(job.id), job]))
      const applicationsById = new Map(applicationRows.map((application) => [String(application.id), application]))
      /*
       * EVERY PERSON THE SCREEN CAN NAME, by user id: the interviewer list first
       * (it is the narrower, more specific one) then the organisation's directory.
       * There is no "or the id" fallback any more - a recruiter shown as "1318"
       * looks like a name that failed to load.
       */
      const peopleById = buildPeopleById(
        recruiterRows.map((recruiter) => ({
          id: recruiter.id,
          name: recruiter.name?.trim() || personDisplayName({ first_name: recruiter.first_name, last_name: recruiter.last_name }),
        })),
        reference.managers,
      )
      const departmentNames = Object.fromEntries(reference.departments.map((department) => [String(department.id), department.name]))
      const candidateRows = Array.from(
        new Map(
          (kanbanResult.data ?? []).map((candidate) => [
            String(candidate.candidate_id ?? candidate.id),
            (() => {
              const application = applicationsById.get(String(candidate.candidate_id ?? candidate.id))
              const jobId = application?.job_id ?? candidate.job_id ?? candidate.position_id
              const job = jobId == null ? undefined : jobsById.get(String(jobId))
              // A server that holds real assignments answers for itself, a null included: the job's creator is only a guess for a server that does not.
              const assignment = readAssignment(application, candidate)
              const recruiterId = assignment.known
                ? assignment.recruiterId
                : application?.recruiter_id
                  ?? candidate.recruiter_id
                  ?? job?.created_by
                  ?? application?.created_by
              return {
                ...application,
                ...candidate,
                job_id: jobId,
                job_title: candidate.job_title ?? candidate.position ?? job?.title,
                current_location: candidate.current_location ?? application?.current_location ?? job?.location,
                source: candidate.source ?? application?.source,
                recruiter_id: recruiterId,
                recruiter_name: assignment.known
                  ? (assignment.recruiterName ?? (recruiterId == null ? null : peopleById[String(recruiterId)] ?? null))
                  : candidate.recruiter_name
                    ?? application?.recruiter_name
                    ?? (recruiterId == null ? null : peopleById[String(recruiterId)] ?? null),
                assignment,
              } as CandidateRow
            })(),
          ]),
        ).values(),
      )
      const candidateRowIds = new Set(candidateRows.map((candidate) => String(candidate.candidate_id ?? candidate.id)))
      applicationRows.forEach((application: JobApplicationApi) => {
        if (candidateRowIds.has(String(application.id))) return
        const job = jobsById.get(String(application.job_id))
        const assignment = readAssignment(application)
        const recruiterId = assignment.known ? assignment.recruiterId : application.recruiter_id ?? job?.created_by ?? application.created_by
        candidateRows.push({
          ...application,
          candidate_id: application.id,
          candidate_name: [application.first_name, application.middle_name, application.last_name].filter(Boolean).join(' '),
          job_title: job?.title,
          stage: candidateStage(application.status, false, hiringStages),
          recruiter_id: recruiterId,
          recruiter_name: assignment.known
            ? (assignment.recruiterName ?? (recruiterId == null ? null : peopleById[String(recruiterId)] ?? null))
            : application.recruiter_name
              ?? (recruiterId == null ? null : peopleById[String(recruiterId)] ?? null),
          assignment,
        } as CandidateRow)
      })
      const counts = new Map<string, number>()
      candidateRows.forEach((row) => {
        const jobId = row.job_id ?? row.position_id
        if (jobId == null) return
        counts.set(String(jobId), (counts.get(String(jobId)) ?? 0) + 1)
      })
      const sentOfferCandidateIds = new Set(
        uniqueOfferRows
          .filter((offer) => offer.status?.trim().toLowerCase() === 'sent')
          .map((offer) => String(offer.application_id)),
      )
      const mappedCandidates = candidateRows.map((row) => mapKanbanCandidate(row, hiringStages)).map((candidate) =>
        sentOfferCandidateIds.has(candidate.id)
          ? { ...candidate, stage: 'Offer' as const, status: 'Offer Sent' }
          : candidate
      )
      const candidatesById = new Map(mappedCandidates.map((row) => [row.id, row]))
      const stageCounts = mappedCandidates.reduce<Record<'Applied' | 'Screened' | 'Assessment' | 'Interview' | 'Offer' | 'Hired', number>>(
        (totals, candidate) => {
          if (candidate.stage !== 'Rejected') totals[candidate.stage] += 1
          return totals
        },
        { Applied: 0, Screened: 0, Assessment: 0, Interview: 0, Offer: 0, Hired: 0 },
      )

      return {
        candidates: mappedCandidates,
        jobRecords: uniqueJobRows,
        jobs: uniqueJobRows.map((job) => mapJob(job, counts, departmentNames)),
        interviews: uniqueInterviewRows.map((row) => mapInterview(row, jobsById, peopleById)),
        interviewRecords: uniqueInterviewRows,
        offers: uniqueOfferRows.map((row) => mapOffer(row, candidatesById, jobsById, peopleById)),
        offerRecords: uniqueOfferRows,
        peopleById,
        teamOverview: teamResult.data,
        pendingFeedbackCount: pendingFeedback.length,
        funnel: funnelResult.data ?? [],
        stageCounts,
        /** The word each stage is shown with: the organisation's own (Master setup > Hiring stages), or the default word where the server gave none. */
        stageLabels: stageLabelsOf(hiringStages),
        /** What the candidate list says about consent (read only); `known` false for a server that does not answer for it. */
        consent: readConsent(kanbanResult),
      }
    },
  })

  const empty = {
    candidates: [] as Candidate[],
    jobs: [] as JobOpening[],
    jobRecords: [] as JobPostingApi[],
    interviews: [] as Interview[],
    interviewRecords: [] as InterviewApi[],
    offers: [] as Offer[],
    offerRecords: [] as TalentOfferApi[],
    peopleById: NO_PEOPLE,
    teamOverview: null as TeamOverviewApi | null,
    pendingFeedbackCount: 0,
    funnel: [] as Array<{ name: string; value: number }>,
    stageCounts: { Applied: 0, Screened: 0, Assessment: 0, Interview: 0, Offer: 0, Hired: 0 },
    stageLabels: DEFAULT_STAGE_LABELS,
    consent: NO_CONSENT_FACTS,
  }

  const moveCandidate = async (candidateId: string, stage: Candidate['stage']) => {
    const previous = queryClient.getQueryData<typeof query.data>(['recruitment'])
    queryClient.setQueryData<typeof query.data>(['recruitment'], (current) => current ? {
      ...current,
      candidates: current.candidates.map((candidate) =>
        candidate.id === candidateId ? { ...candidate, stage } : candidate
      ),
    } : current)

    try {
      await recruitmentService.moveCandidate(candidateId, stage)
      await queryClient.invalidateQueries({ queryKey: ['recruitment'] })
    } catch (cause) {
      queryClient.setQueryData(['recruitment'], previous)
      throw cause
    }
  }

  return {
    ...(query.data ?? empty),
    loading: query.isPending,
    error: query.error instanceof Error ? query.error.message : null,
    /** The server refused (403): a retry cannot help, so the screen shows the permission message instead of Try again. */
    forbidden: isAccessDenied(query.error),
    refresh: () => queryClient.invalidateQueries({ queryKey: ['recruitment'] }),
    moveCandidate,
  }
}

/**
 * The requisition list, one server page at a time.
 *
 * It was fetched once as (1, 50) with no way to reach row 51, and the KPI above it
 * counted whatever came back. The endpoint pages (page, limit) and reports `total`,
 * so the list pages and the KPI uses the total. Its key sits under ['recruitment'],
 * so every refresh() of the screen refetches it too.
 */
export function useRequisitions(page: number, limit: number, peopleById: PeopleById) {
  const query = useQuery({
    queryKey: ['recruitment', 'requisitions', page, limit],
    queryFn: () => recruitmentService.getRequisitions(page, limit),
    // Keep the rows on screen while the next page loads, instead of flashing empty.
    placeholderData: keepPreviousData,
  })
  const rows = useMemo(
    () => uniqueById(query.data?.data ?? []).map((row) => mapRequisition(row, peopleById)),
    [query.data, peopleById],
  )
  const returned = query.data?.data?.length ?? 0
  const apiTotal = query.data?.total
  return {
    requisitions: rows,
    /** The API's own count of every requisition (open and awaiting approval), not the length of this page. */
    total: apiTotal != null && Number.isFinite(Number(apiTotal)) ? Number(apiTotal) : returned,
    loading: query.isPending,
    fetching: query.isFetching,
    error: query.error instanceof Error ? query.error.message : null,
    forbidden: isAccessDenied(query.error),
  }
}

export function useCandidateScreeningResult(candidateId: string | null) {
  return useQuery({
    queryKey: [`candidate-screening-result-${candidateId}`],
    queryFn: () => recruitmentService.getCandidateProfile(candidateId!),
    enabled: Boolean(candidateId),
  })
}
