import type { CandidateReportApi } from '@/types/recruitment'
import {
  bandLabel,
  decidedLine,
  decisionLabel,
  dayText,
  noRoundsText,
  percentText,
  roundDate,
  roundHeading,
  roundResult,
} from './candidate-report-format'

/**
 * THE CANDIDATE REPORT ON PAPER (Talent interviewer programme, wave 1, 26 Dec 2026).
 *
 * The report lives in a drawer, and a drawer cannot be printed: it is one screen tall and clips what is below it. So the Print button puts THIS copy straight into the page's body for the
 * moment of printing, and the one `@media print` block below hides everything else on the page and shows this and nothing more. On the screen the copy is never visible.
 *
 * What goes on paper: who the candidate is and what they applied for, every test with its band, percent, pass mark and result, the competencies of each test against the level the role requires,
 * the shortlist decision with who took it and why, and the interviews. What does NOT: contact details, expected pay, the offer, notes. A printed report is easy to leave on a desk.
 * No colour carries anything (the words do), so a black and white printer loses nothing.
 */
export function CandidateReportPrint({ report }: { report: CandidateReportApi }) {
  const rounds = report.assessment?.rounds ?? []
  const total = report.assessment?.rounds_total ?? rounds.length
  const verdict = report.verdict
  const interviews = report.interviews ?? []
  const printed = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <div data-print-root="candidate-report" aria-hidden="true">
      <style>{`
        @media screen { [data-print-root] { display: none; } }
        @media print {
          @page { size: A4 portrait; margin: 14mm; }
          html, body, body[data-scroll-locked] { height: auto !important; overflow: visible !important; position: static !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          body > *:not([data-print-root]) { display: none !important; }
          [data-print-root] { display: block; color: #000; background: #fff; font-size: 10.5pt; line-height: 1.4; }
          [data-print-root] h1 { font-size: 16pt; font-weight: 500; margin: 0 0 2pt; }
          [data-print-root] h2 { font-size: 12pt; font-weight: 500; margin: 14pt 0 4pt; }
          [data-print-root] h3 { font-size: 10.5pt; font-weight: 500; margin: 8pt 0 2pt; }
          [data-print-root] p { margin: 0 0 3pt; }
          [data-print-root] table { width: 100%; border-collapse: collapse; margin: 2pt 0 6pt; }
          [data-print-root] th, [data-print-root] td { border-bottom: 0.5pt solid #888; padding: 2pt 4pt; text-align: left; vertical-align: top; font-weight: 400; }
          [data-print-root] th { font-weight: 500; }
          [data-print-root] section { break-inside: avoid; }
          [data-print-root] .muted { color: #444; }
        }
      `}</style>

      <h1>Candidate report</h1>
      <p>
        {report.application.name}
        {report.application.job_title ? `, ${report.application.job_title}` : ''}
        {report.application.department ? `, ${report.application.department}` : ''}
      </p>
      <p className="muted">
        Stage: {report.application.stage}
        {dayText(report.application.applied_on) ? `. Applied on ${dayText(report.application.applied_on)}.` : '.'}
      </p>

      <h2>Tests</h2>
      {rounds.length === 0 ? (
        <p>{noRoundsText(total)}</p>
      ) : (
        rounds.map((round) => {
          const when = roundDate(round)

          return (
            <section key={round.round_no}>
              <h3>
                {roundHeading(round, total)}: {round.name}
              </h3>
              <table>
                <tbody>
                  <tr>
                    <th scope="row">Reading</th>
                    <td>{bandLabel(round.band)}</td>
                    <th scope="row">Result</th>
                    <td>{roundResult(round)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Score</th>
                    <td>{percentText(round.percent)}</td>
                    <th scope="row">Pass mark</th>
                    <td>{percentText(round.pass_percent)}</td>
                  </tr>
                  {when && (
                    <tr>
                      <th scope="row">{when.label}</th>
                      <td colSpan={3}>{when.value}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {round.competencies.length > 0 && (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Competency</th>
                      <th scope="col">Level reached</th>
                      <th scope="col">Level required</th>
                    </tr>
                  </thead>
                  <tbody>
                    {round.competencies.map((competency) => (
                      <tr key={competency.competency_id}>
                        <td>
                          {competency.name}
                          {competency.mandatory ? ' (mandatory)' : ''}
                        </td>
                        <td>{competency.level === null ? 'Not measured yet' : `Level ${competency.level}`}</td>
                        <td>{competency.required_level === null ? 'No level set' : `Level ${competency.required_level}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )
        })
      )}

      {verdict && (
        <section>
          <h2>Shortlist decision</h2>
          <p>{decisionLabel(verdict.value)}</p>
          {decidedLine(verdict) && <p className="muted">{decidedLine(verdict)}.</p>}
          {verdict.value && verdict.reason && <p>Reason: {verdict.reason}</p>}
        </section>
      )}

      {interviews.length > 0 && (
        <section>
          <h2>Interviews</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Interview</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
                <th scope="col">Panel</th>
              </tr>
            </thead>
            <tbody>
              {interviews.map((interview) => (
                <tr key={interview.interview_no}>
                  <td>Interview {interview.interview_no}</td>
                  <td>
                    {[dayText(interview.date), interview.time].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td>{interview.status}</td>
                  <td>{(interview.interviewers ?? []).map((person) => person.name).filter(Boolean).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="muted">Printed on {printed}. For the hiring team only. Test results support a hiring decision; a person takes it.</p>
    </div>
  )
}
