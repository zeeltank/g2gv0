'use client'

import type { TourIllustration } from '@/lib/client-presentation/tour'

import type { gsap } from '../motion/gsap'

/**
 * Drawn, animated dashboards for the Features step of a tour, used where the live screen cannot be shown (it lists real people and their overdue work, or an
 * empty window, or a run history that is mostly errors). They draw ONLY the elements the product's own screen has (the sheet of the module lists them), they
 * carry no numbers and no names, and every one says "Illustrative sample" in its own corner.
 *
 * MOTION (three layers, as the motion-design skill asks): PRIMARY the picture builds itself (tiles fade up, bars fill, a line is drawn, cards drop in); SECONDARY a
 * pointer then performs the module's own main action and the picture answers it (a candidate is dragged to the next stage, the window of a dashboard is
 * switched, a certificate is claimed, an analysis creates its suggestions); AMBIENT the pointer's click ripple and the countdown that keeps running. Every
 * action is a feature line of the module's sheet. All of it is part of the slide's ONE paused GSAP timeline (buildDashArt is called from buildTour), so a
 * state is still a time on the timeline: Next, Back, ?beat= and the video renderer all show the same picture.
 */
const INK = '#0c2a4a', BLUE = '#1088f6', GREEN = '#74cd23', MARK = '#ffd84d', CORAL = '#ef6a5b', ORANGE = '#f2a33a', GREY = '#d9e2ee', TRACK = '#e6edf6', PAPER = '#f6f8fb', LINE = '#d3deeb'
const PASTEL = ['#cfe6ff', '#e4f3c9', '#ffe7a3', '#f6d3cd', '#d9d3f2']

const Chrome = ({ title, pill }: { title: string; pill?: boolean }) => (
  <>
    <rect x="2" y="2" width="596" height="396" rx="12" fill={PAPER} stroke="#c3cfdf" strokeWidth="2" />
    <circle cx="20" cy="20" r="4.5" fill="#e4b0a8" />
    <circle cx="34" cy="20" r="4.5" fill="#ecd48c" />
    <circle cx="48" cy="20" r="4.5" fill="#b9d89a" />
    {pill !== false && (
      <g className="da-pill">
        <rect x="436" y="9" width="150" height="22" rx="11" fill="#fff2b8" stroke={INK} strokeWidth="1.2" />
        <text x="511" y="24.5" textAnchor="middle" fontSize="12.5" fontWeight="700" fill={INK}>Illustrative sample</text>
      </g>
    )}
    <text x="20" y="58" fontSize="17" fontWeight="800" fill={INK}>{title}</text>
  </>
)

const Panel = ({ x, y, w, h, title, sub }: { x: number; y: number; w: number; h: number; title: string; sub?: string }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="8" fill="#fff" stroke={LINE} strokeWidth="1.5" />
    <text x={x + 12} y={y + 20} fontSize="12.5" fontWeight="800" fill={INK}>{title}</text>
    {sub && <text x={x + 12} y={y + 35} fontSize="10.5" fill="#5d7088">{sub}</text>}
  </g>
)

/** A headline tile: an accent, its label and either a filling bar or a drawn sparkline (no number is printed). */
const Tile = ({ i, label, color, fill, spark, n = 4 }: { i: number; label: string; color: string; fill?: number; spark?: number[]; n?: number }) => {
  const w = (576 - (n - 1) * 8) / n
  const x = 12 + i * (w + 8)
  const iw = w - 20
  const top = Math.max(1, ...(spark ?? []))
  const pts = (spark ?? []).map((v, k, a) => `${k ? 'L' : 'M'}${x + 10 + (k * iw) / (a.length - 1)} ${128 - (v / top) * 15}`).join(' ')
  return (
    <g className={`da-tile da-t${i}`}>
      <rect className="da-box" x={x} y="70" width={w} height="64" rx="8" fill="#fff" stroke={LINE} strokeWidth="1.5" />
      <rect x={x + 10} y="80" width="26" height="4" rx="2" fill={color} />
      <text x={x + 10} y="104" fontSize={n > 4 ? 10.5 : 11.5} fontWeight="700" fill={INK}>{label}</text>
      {fill !== undefined && (
        <>
          <rect x={x + 10} y="114" width={iw} height="8" rx="4" fill={TRACK} />
          <rect className="da-fillx" x={x + 10} y="114" width={iw * fill} height="8" rx="4" fill={color} />
        </>
      )}
      {spark && <path className="da-draw" d={pts} pathLength={1} strokeDasharray="1" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  )
}

/** A ring that is drawn round to `to` of the circle (a share of the whole, never a number). Dash lengths are in real units: the circumference is `data-c`, the end offset `data-to`.
 *  `late` rings are drawn by an action of the pointer, not by the build; `timer` rings keep draining while the pointer works. */
const Ring = ({ cx, cy, r, to, color, w = 9, late, timer }: { cx: number; cy: number; r: number; to: number; color: string; w?: number; late?: boolean; timer?: boolean }) => {
  const c = Math.round(2 * Math.PI * r * 100) / 100
  const off = Math.round(c * (1 - to) * 100) / 100
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={TRACK} strokeWidth={w} />
      <circle className={late ? 'da-ring-late' : timer ? 'da-ring da-timer' : 'da-ring'} data-c={c} data-to={off} cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} transform={`rotate(-90 ${cx} ${cy})`} />
    </>
  )
}

/** A small pill button or chip. */
const Pill = ({ x, y, w, h = 22, text, fill = '#fff', stroke = LINE, color = INK, size = 11, className }: { x: number; y: number; w: number; h?: number; text: string; fill?: string; stroke?: string; color?: string; size?: number; className?: string }) => (
  <g className={className}>
    <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} stroke={stroke} strokeWidth="1.4" />
    <text x={x + w / 2} y={y + h / 2 + size * 0.36} textAnchor="middle" fontSize={size} fontWeight="700" fill={color}>{text}</text>
  </g>
)

function TaskDashboard() {
  const cols = [
    { name: 'To do', color: '#9aa9bd', n: 3 },
    { name: 'Doing', color: BLUE, n: 4 },
    { name: 'On Hold', color: ORANGE, n: 2 },
    { name: 'Done', color: GREEN, n: 3 },
  ]
  const load = [1, 0.84, 0.7, 0.52, 0.36]
  return (
    <>
      <Chrome title="Task Management Dashboard" />
      <Tile i={0} label="Active Tasks" color={BLUE} fill={0.72} />
      <Tile i={1} label="Awaiting Review" color={ORANGE} fill={0.38} />
      <Tile i={2} label="Blocked / Overdue" color={CORAL} fill={0.5} />
      <Tile i={3} label="Completed" color={GREEN} fill={0.84} />
      <Panel x={12} y={146} w={370} h={242} title="Board by status" />
      {cols.map((c, ci) => {
        const x = 24 + ci * 88
        return (
          <g key={c.name}>
            <rect x={x} y="176" width="80" height="200" rx="6" fill="#eef3f9" />
            <circle cx={x + 11} cy="190" r="4" fill={c.color} />
            <text x={x + 19} y="194" fontSize="10.5" fontWeight="700" fill={INK}>{c.name}</text>
            {Array.from({ length: c.n }, (_, k) => (
              <g className="da-drop" key={k}>
                <rect x={x + 6} y={204 + k * 44} width="68" height="36" rx="5" fill="#fff" stroke={LINE} strokeWidth="1.2" />
                <rect x={x + 6} y={204 + k * 44} width="4" height="36" rx="2" fill={c.color} />
                <rect x={x + 16} y={213 + k * 44} width="44" height="5" rx="2.5" fill={GREY} />
                <rect x={x + 16} y={224 + k * 44} width="30" height="5" rx="2.5" fill={GREY} />
              </g>
            ))}
          </g>
        )
      })}
      <Panel x={394} y={146} w={194} h={242} title="Team workload" />
      {load.map((v, i) => (
        <g key={i}>
          <circle cx="414" cy={196 + i * 38} r="10" fill={PASTEL[i % PASTEL.length]} stroke={INK} strokeWidth="1" />
          <rect x="432" y={190 + i * 38} width="144" height="12" rx="6" fill={TRACK} />
          <rect className="da-fillx" x="432" y={190 + i * 38} width={144 * v} height="12" rx="6" fill={BLUE} />
        </g>
      ))}
    </>
  )
}

function IntelligenceFindings() {
  const domains = ['People', 'Hiring', 'Learning', 'Tasks', 'Sales', 'Platform']
  const cards: { y: number; color: string; rows: string[]; fill: number }[] = [
    { y: 72, color: ORANGE, rows: ['What happened', 'Why it matters'], fill: 0.78 },
    { y: 232, color: BLUE, rows: ['What happened', 'Why it matters'], fill: 0.46 },
  ]
  return (
    <>
      <Chrome title="Intelligence" />
      <Panel x={12} y={72} w={158} h={316} title="Management domains" />
      {domains.map((d, i) => (
        <g key={d} className="da-tile">
          <rect x="22" y={106 + i * 46} width="138" height="36" rx="7" fill={i === 0 ? '#e3f0ff' : '#f3f6fa'} stroke={i === 0 ? BLUE : LINE} strokeWidth="1.4" />
          <text x="34" y={129 + i * 46} fontSize="12.5" fontWeight="700" fill={INK}>{d}</text>
          <circle cx="144" cy={124 + i * 46} r="5" fill={i % 3 === 0 ? ORANGE : i % 3 === 1 ? BLUE : GREEN} />
        </g>
      ))}
      {cards.map((c, i) => (
        <g key={i} className="da-slide">
          <rect className={`da-cardbox da-cardbox${i}`} x="182" y={c.y} width="406" height="152" rx="8" fill="#fff" stroke={LINE} strokeWidth="1.5" />
          <rect x="182" y={c.y} width="5" height="152" rx="2.5" fill={c.color} />
          <rect x="200" y={c.y + 14} width="190" height="9" rx="4.5" fill={INK} opacity="0.7" />
          <rect x="496" y={c.y + 9} width="80" height="19" rx="9.5" fill="#fff2b8" />
          <text x="536" y={c.y + 22.5} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={INK}>Provisional</text>
          {c.rows.map((r, k) => (
            <g key={r}>
              <text x="200" y={c.y + 48 + k * 25} fontSize="10.5" fontWeight="700" fill="#5d7088">{r}</text>
              <rect x="300" y={c.y + 41 + k * 25} width={250 - k * 40} height="6" rx="3" fill={GREY} />
            </g>
          ))}
          <text x="200" y={c.y + 98} fontSize="10.5" fontWeight="700" fill="#5d7088">Evidence</text>
          {[0, 1, 2].map((k) => <rect key={k} x={300 + k * 56} y={c.y + 88} width="48" height="14" rx="7" fill="#eef3f9" stroke={LINE} strokeWidth="1" />)}
          <text x="200" y={c.y + 126} fontSize="10.5" fontWeight="700" fill="#5d7088">Data behind it</text>
          <rect x="300" y={c.y + 119} width="150" height="9" rx="4.5" fill={TRACK} />
          <rect className="da-fillx" x="300" y={c.y + 119} width={150 * c.fill} height="9" rx="4.5" fill={BLUE} />
          <g className={`da-btn da-btn${i}`}>
            <rect x="478" y={c.y + 113} width="98" height="21" rx="10.5" fill={BLUE} />
            <text x="527" y={c.y + 127.5} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff">Open module</text>
          </g>
        </g>
      ))}
    </>
  )
}

function AgentDashboard() {
  const ok = [60, 84, 70, 110, 96, 60, 120, 100, 76, 130, 104, 90, 118, 140]
  const bad = [0, 14, 0, 20, 10, 0, 0, 26, 0, 12, 0, 16, 0, 18]
  const rows = ['success', 'success', 'error', 'success', 'success']
  return (
    <>
      <Chrome title="Agent Dashboard" />
      <g className="da-sel">
        <rect x="470" y="40" width="116" height="22" rx="11" fill="#fff" stroke={LINE} strokeWidth="1.5" />
        <text x="484" y="55" fontSize="11" fill={INK}>Last 7 days</text>
      </g>
      <Tile i={0} label="Agents" color={BLUE} spark={[1, 1.6, 1.3, 2.2, 2.6, 3]} />
      <Tile i={1} label="Total Runs" color={GREEN} spark={[0.8, 1.4, 1.2, 2, 2.4, 3.2]} />
      <Tile i={2} label="Success Rate" color={ORANGE} spark={[2, 1.6, 2.2, 2, 2.6, 2.8]} />
      <Tile i={3} label="Token Use" color="#7a6bd8" spark={[0.6, 1.2, 1, 1.9, 2.5, 3]} />
      <Panel x={12} y={146} w={376} h={242} title="Run activity" sub="Successes and failures per day" />
      <line x1="26" y1="362" x2="374" y2="362" stroke={LINE} strokeWidth="1.5" />
      {ok.map((h, i) => (
        <g className="da-growy" key={i}>
          <rect x={30 + i * 24.4} y={362 - h} width="15" height={h} rx="2" fill={BLUE} />
          {bad[i] > 0 && <rect x={30 + i * 24.4} y={362 - h - bad[i]} width="15" height={bad[i]} rx="2" fill={CORAL} />}
        </g>
      ))}
      <circle cx="30" cy="378" r="4" fill={BLUE} />
      <text x="40" y="382" fontSize="10.5" fill="#5d7088">Success</text>
      <circle cx="98" cy="378" r="4" fill={CORAL} />
      <text x="108" y="382" fontSize="10.5" fill="#5d7088">Failed</text>
      <Panel x={398} y={146} w={190} h={242} title="Recent runs" />
      {rows.map((r, i) => (
        <g className="da-slide" key={i}>
          <rect x="410" y={178 + i * 41} width="56" height="18" rx="9" fill={r === 'success' ? '#e3f6d2' : '#fde0dc'} />
          <text x="438" y={191 + i * 41} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={r === 'success' ? '#3e7d0d' : '#b8402f'}>{r}</text>
          <rect x="528" y={182 + i * 41} width="48" height="10" rx="5" fill={GREY} />
          <rect x="410" y={202 + i * 41} width="108" height="7" rx="3.5" fill={GREY} />
        </g>
      ))}
    </>
  )
}

function AgentAnalytics() {
  const xs = Array.from({ length: 12 }, (_, i) => 44 + i * 46)
  const run = [200, 186, 192, 170, 176, 150, 158, 134, 140, 120, 126, 104]
  const fail = [10, 8, 14, 10, 12, 18, 10, 14, 12, 16, 10, 12]
  const line = xs.map((x, i) => `${i ? 'L' : 'M'}${x} ${run[i]}`).join(' ')
  const area = `M${xs[0]} 226 ` + xs.map((x, i) => `L${x} ${226 - fail[i]}`).join(' ') + ` L${xs[xs.length - 1]} 226 Z`
  const table = [[0.9, 0.2, 0.8], [0.7, 0.35, 0.6], [0.5, 0.1, 0.5], [0.32, 0.25, 0.3]]
  return (
    <>
      <Chrome title="Agent Analytics" />
      <rect x="372" y="40" width="94" height="22" rx="11" fill="#fff" stroke={LINE} strokeWidth="1.5" />
      <text x="386" y="55" fontSize="11" fill={INK}>All Agents</text>
      <g className="da-sel">
        <rect x="474" y="40" width="112" height="22" rx="11" fill="#fff" stroke={LINE} strokeWidth="1.5" />
        <text x="488" y="55" fontSize="11" fill={INK}>Last 30 days</text>
      </g>
      <Panel x={12} y={72} w={576} h={170} title="Daily trend" sub="Runs, with the failed share shaded" />
      <line x1="28" y1="226" x2="572" y2="226" stroke={LINE} strokeWidth="1.5" />
      <path className="da-fade" d={area} fill={CORAL} opacity="0.28" />
      <path className="da-draw" d={line} pathLength={1} strokeDasharray="1" fill="none" stroke={BLUE} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      {xs.map((x, i) => <circle className="da-pop" key={i} cx={x} cy={run[i]} r="4.5" fill="#fff" stroke={BLUE} strokeWidth="2.4" />)}
      <Panel x={12} y={252} w={224} h={136} title="Run outcomes" sub="Distribution across the window" />
      <g className="da-fillx">
        <rect x="24" y="300" width="160" height="14" rx="7" fill={GREEN} />
        <rect x="184" y="300" width="40" height="14" rx="7" fill={CORAL} />
      </g>
      <circle cx="30" cy="336" r="4" fill={GREEN} />
      <text x="40" y="340" fontSize="11" fill={INK}>Success</text>
      <circle cx="30" cy="358" r="4" fill={CORAL} />
      <text x="40" y="362" fontSize="11" fill={INK}>Error</text>
      <Panel x={248} y={252} w={340} h={136} title="Per-agent table" />
      <text x="376" y="286" fontSize="10" fontWeight="700" fill="#5d7088">Runs</text>
      <text x="464" y="286" fontSize="10" fontWeight="700" fill="#5d7088">Failed</text>
      <text x="524" y="286" fontSize="10" fontWeight="700" fill="#5d7088">Tokens</text>
      {table.map(([r, f, t], i) => (
        <g key={i}>
          <rect x="260" y={296 + i * 22} width="96" height="8" rx="4" fill={GREY} />
          <rect className="da-fillx" x="376" y={294 + i * 22} width={72 * r} height="11" rx="5.5" fill={BLUE} />
          <rect className="da-fillx" x="464" y={294 + i * 22} width={44 * f} height="11" rx="5.5" fill={CORAL} />
          <rect className="da-fillx" x="524" y={294 + i * 22} width={56 * t} height="11" rx="5.5" fill="#7a6bd8" />
        </g>
      ))}
    </>
  )
}

function AgentReflection() {
  const types: [string, number][] = [['Rate limit', 1], ['Timeout', 0.76], ['Token', 0.58], ['Unauthorized', 0.4], ['Network', 0.27]]
  const seg: [string, number, number][] = [['Open', 320, 44], ['Applied', 366, 56], ['Dismissed', 424, 70], ['All', 496, 34]]
  return (
    <>
      <Chrome title="Reflection" />
      <g className="da-run">
        <rect x="450" y="40" width="136" height="24" rx="12" fill={BLUE} />
        <text x="518" y="56" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">Run New Analysis</text>
      </g>
      <Panel x={12} y={74} w={284} h={314} title="Failure patterns" sub="Grouped from the error messages of failed runs" />
      {types.map(([name, v], i) => (
        <g key={name}>
          <text x="24" y={132 + i * 52} fontSize="12" fontWeight="700" fill={INK}>{name}</text>
          <rect x="24" y={140 + i * 52} width="260" height="12" rx="6" fill="#f3e3e0" />
          <rect className="da-fillx" x="24" y={140 + i * 52} width={260 * v} height="12" rx="6" fill={CORAL} />
          <rect x="24" y={160 + i * 52} width={150 - i * 14} height="5" rx="2.5" fill={GREY} />
        </g>
      ))}
      <Panel x={308} y={74} w={280} h={314} title="Suggestions" sub="Generated from the patterns" />
      {seg.map(([name, x, w], i) => (
        <g key={name}>
          <rect x={x} y="116" width={w} height="20" rx="10" fill={i === 0 ? MARK : '#fff'} stroke={i === 0 ? INK : LINE} strokeWidth="1.2" />
          <text x={x + w / 2} y="130" textAnchor="middle" fontSize="10.5" fontWeight="700" fill={INK}>{name}</text>
        </g>
      ))}
      <g className="da-empty">
        <circle cx="448" cy="228" r="18" fill="#eef3f9" stroke={LINE} strokeWidth="1.5" />
        <path d="M441 228 a7 7 0 1 1 14 0 c0 4 -3 5 -3 9 h-8 c0 -4 -3 -5 -3 -9 z" fill="none" stroke="#9aa9bd" strokeWidth="1.8" strokeLinejoin="round" />
        <rect x="392" y="262" width="112" height="7" rx="3.5" fill={GREY} />
        <rect x="408" y="278" width="80" height="6" rx="3" fill="#e6edf6" />
      </g>
      {[0, 1, 2].map((i) => (
        <g className="da-late" key={i}>
          <rect x="320" y={150 + i * 78} width="256" height="68" rx="8" fill="#fff" stroke={LINE} strokeWidth="1.5" />
          <rect x="320" y={150 + i * 78} width="5" height="68" rx="2.5" fill={ORANGE} />
          <rect x="338" y={164 + i * 78} width="140" height="7" rx="3.5" fill={GREY} />
          <rect x="338" y={180 + i * 78} width="200" height="5" rx="2.5" fill={GREY} />
          <rect x="338" y={193 + i * 78} width="120" height="5" rx="2.5" fill={GREY} />
          <rect x="508" y={160 + i * 78} width="56" height="18" rx="9" fill="#fff2b8" />
          <text x="536" y={173 + i * 78} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={INK}>Open</text>
        </g>
      ))}
    </>
  )
}

function TalentDashboard() {
  const stages: [string, number][] = [['Applied', 1], ['Screened', 0.78], ['Interview', 0.52], ['Offer', 0.3], ['Hired', 0.2]]
  const filters: [string, number, number][] = [['Department', 308, 90], ['Location', 406, 76], ['Date range', 490, 96]]
  return (
    <>
      <Chrome title="Talent Dashboard" />
      {filters.map(([t, x, w], i) => <Pill key={t} className={`da-f da-f${i}`} x={x} y={40} w={w} text={t} />)}
      <Tile n={5} i={0} label="Open Positions" color={BLUE} fill={0.6} />
      <Tile n={5} i={1} label="Candidates" color={GREEN} fill={0.8} />
      <Tile n={5} i={2} label="Onboarding" color={ORANGE} fill={0.4} />
      <Tile n={5} i={3} label="Mobility" color="#7a6bd8" fill={0.3} />
      <Tile n={5} i={4} label="Offboarding" color={CORAL} fill={0.2} />
      <Panel x={12} y={146} w={230} h={242} title="Hiring pipeline" />
      {stages.map(([name, v], i) => (
        <g key={name}>
          <text x="24" y={206 + i * 36} fontSize="10.5" fontWeight="700" fill={INK}>{name}</text>
          <rect x="92" y={194 + i * 36} width="136" height="16" rx="8" fill={TRACK} />
          <rect className="da-fillx da-pipe" x="92" y={194 + i * 36} width={136 * v} height="16" rx="8" fill={BLUE} opacity={1 - i * 0.12} />
        </g>
      ))}
      <Panel x={254} y={146} w={154} h={118} title="Onboarding progress" />
      <Ring cx={331} cy={214} r={28} to={0.72} color={GREEN} />
      <Panel x={254} y={272} w={154} h={116} title="My action items" />
      {[0, 1, 2].map((i) => (
        <g className="da-slide" key={i}>
          <circle cx="272" cy={312 + i * 26} r="6" fill="#fff" stroke={ORANGE} strokeWidth="2" />
          <rect x="286" y={308 + i * 26} width={108 - i * 14} height="7" rx="3.5" fill={GREY} />
        </g>
      ))}
      <Panel x={420} y={146} w={168} h={242} title="Recent activity" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g className="da-slide" key={i}>
          <circle cx="440" cy={196 + i * 38} r="10" fill={PASTEL[i % PASTEL.length]} stroke={INK} strokeWidth="1" />
          <rect x="458" y={188 + i * 38} width="112" height="7" rx="3.5" fill={GREY} />
          <rect x="458" y={200 + i * 38} width="76" height="6" rx="3" fill="#e8eef6" />
        </g>
      ))}
    </>
  )
}

function RecruitmentBoard() {
  const stages: [string, string, number][] = [['Applied', '#9aa9bd', 4], ['Screened', BLUE, 3], ['Assessment', ORANGE, 2], ['Interview', '#7a6bd8', 2], ['Offer', GREEN, 1], ['Hired', '#4aa31a', 1]]
  const card = (x: number, k: number, color: string) => (
    <>
      <rect x={x + 5} y={136 + k * 46} width="51" height="38" rx="5" fill="#fff" stroke={LINE} strokeWidth="1.2" />
      <rect x={x + 5} y={136 + k * 46} width="4" height="38" rx="2" fill={color} />
      <rect x={x + 14} y={145 + k * 46} width="34" height="5" rx="2.5" fill={GREY} />
      <rect x={x + 14} y={156 + k * 46} width="24" height="5" rx="2.5" fill="#e0e8f2" />
    </>
  )
  return (
    <>
      <Chrome title="Recruitment" />
      <Pill x={486} y={40} w={100} h={24} text="Post a Job" fill={BLUE} stroke={BLUE} color="#fff" size={11.5} />
      <Panel x={12} y={72} w={150} h={316} title="Job openings" />
      {[0, 1, 2].map((i) => (
        <g className="da-slide" key={i}>
          <rect x="22" y={104 + i * 64} width="130" height="54" rx="7" fill="#f3f6fa" stroke={LINE} strokeWidth="1.2" />
          <rect x="32" y={116 + i * 64} width={92 - i * 10} height="7" rx="3.5" fill={GREY} />
          <rect x="32" y={129 + i * 64} width="60" height="5" rx="2.5" fill="#e0e8f2" />
          <rect x="32" y={140 + i * 64} width="40" height="13" rx="6.5" fill="#e3f6d2" />
          <text x="52" y={150 + i * 64} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#3e7d0d">Open</text>
        </g>
      ))}
      <Pill x={22} y={304} w={130} h={24} text="Careers page" stroke={BLUE} color={BLUE} />
      <Panel x={174} y={72} w={414} h={316} title="Candidate board" />
      {stages.map(([name, color, n], ci) => {
        const x = 184 + ci * 67
        // the first Screened card is drawn last (below), so it can be dragged over the next column
        const first = ci === 1 ? 1 : 0
        return (
          <g key={name}>
            <rect x={x} y="102" width="61" height="274" rx="6" fill="#eef3f9" />
            <rect x={x} y="102" width="61" height="4" rx="2" fill={color} />
            <text x={x + 30.5} y="124" textAnchor="middle" fontSize="9.5" fontWeight="700" fill={INK}>{name}</text>
            {Array.from({ length: n - first }, (_, j) => (
              <g className="da-drop" key={j}>{card(x, j + first, color)}</g>
            ))}
          </g>
        )
      })}
      <g className="da-drop da-drag">{card(251, 0, BLUE)}</g>
    </>
  )
}

function MyCapability() {
  const skills = [{ cur: 4, need: 4 }, { cur: 3, need: 4, gap: true }, { cur: 2, need: 3, gap: true }, { cur: 4, need: 3 }, { cur: 3, need: 3 }]
  const xs = [402, 436, 470, 504, 538, 572]
  const ys = [350, 342, 344, 322, 312, 292]
  const line = xs.map((x, i) => `${i ? 'L' : 'M'}${x} ${ys[i]}`).join(' ')
  return (
    <>
      <Chrome title="My Capability" />
      <Panel x={12} y={72} w={360} h={316} title="Skills your role needs" sub="Your level against the level the role asks for" />
      {skills.map((k, i) => {
        const y = 116 + i * 53
        return (
          <g key={i}>
            <rect x="24" y={y + 2} width={104 - i * 6} height="8" rx="4" fill={GREY} />
            <rect x="24" y={y + 17} width="64" height="5" rx="2.5" fill="#e0e8f2" />
            {[0, 1, 2, 3, 4].map((d) => <circle className="da-pop" key={d} cx={160 + d * 24} cy={y + 10} r="8" fill={d < k.cur ? BLUE : TRACK} />)}
            <circle cx={160 + (k.need - 1) * 24} cy={y + 10} r="11.5" fill="none" stroke={INK} strokeWidth="1.4" strokeDasharray="3 2.2" />
            {k.gap && <Pill x={282} y={y} w={84} h={20} text="Course assigned" fill="#e3f0ff" stroke={BLUE} color={BLUE} size={10} />}
          </g>
        )
      })}
      <Panel x={384} y={72} w={204} h={138} title="Self-rating" />
      {[0, 1, 2, 3, 4].map((d) => <circle className={`da-pop da-rate da-rate${d}`} key={d} cx={414 + d * 38} cy={122} r="12" fill={d === 2 ? BLUE : '#fff'} stroke={d === 2 ? BLUE : LINE} strokeWidth="2" />)}
      <Pill x={414} y={160} w={144} h={26} text="Take assessment" fill={BLUE} stroke={BLUE} color="#fff" size={11.5} />
      <Panel x={384} y={220} w={204} h={168} title="Capability over time" />
      <line x1="396" y1="366" x2="580" y2="366" stroke={LINE} strokeWidth="1.5" />
      <path className="da-draw" d={line} pathLength={1} strokeDasharray="1" fill="none" stroke={BLUE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {xs.map((x, i) => <circle className="da-pop" key={i} cx={x} cy={ys[i]} r="4" fill="#fff" stroke={BLUE} strokeWidth="2.2" />)}
    </>
  )
}

function MyLearning() {
  const courses = [0.85, 0.5, 0.2]
  const sparks = Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return [256 + Math.cos(a) * 23, 338 + Math.sin(a) * 23, 256 + Math.cos(a) * 33, 338 + Math.sin(a) * 33] })
  return (
    <>
      <Chrome title="My Learning" />
      <Panel x={12} y={72} w={190} h={316} title="My courses" />
      {courses.map((v, i) => (
        <g className="da-slide" key={i}>
          <rect x="22" y={104 + i * 94} width="170" height="84" rx="8" fill="#f3f6fa" stroke={LINE} strokeWidth="1.2" />
          <rect x="32" y={114 + i * 94} width="46" height="46" rx="6" fill={PASTEL[i]} stroke={INK} strokeWidth="1" />
          <polygon points={`49,${126 + i * 94} 49,${148 + i * 94} 66,${137 + i * 94}`} fill={INK} opacity="0.75" />
          <rect x="88" y={118 + i * 94} width="92" height="8" rx="4" fill={GREY} />
          <rect x="88" y={132 + i * 94} width="64" height="5" rx="2.5" fill="#e0e8f2" />
          <rect x="32" y={170 + i * 94} width="150" height="8" rx="4" fill={TRACK} />
          <rect className="da-fillx" x="32" y={170 + i * 94} width={150 * v} height="8" rx="4" fill={GREEN} />
        </g>
      ))}
      <Panel x={214} y={72} w={374} h={316} title="Course player" />
      <rect x="226" y="104" width="226" height="148" rx="8" fill={INK} opacity="0.9" />
      <polygon className="da-pop" points="322,150 322,206 366,178" fill="#fff" />
      <rect x="226" y="240" width="226" height="6" rx="3" fill="#3a5675" />
      <rect className="da-fillx" x="226" y="240" width="130" height="6" rx="3" fill={BLUE} />
      {[0, 1, 2, 3].map((i) => (
        <g className="da-slide" key={i}>
          <circle cx="474" cy={116 + i * 36} r="8" fill={i < 2 ? GREEN : '#fff'} stroke={i < 2 ? GREEN : LINE} strokeWidth="2" />
          <rect x="490" y={112 + i * 36} width={82 - i * 6} height="7" rx="3.5" fill={GREY} />
        </g>
      ))}
      <Pill x={226} y={268} w={64} text="Notes" />
      <Pill x={298} y={268} w={88} text="Discussion" />
      <Pill x={394} y={268} w={58} text="Quiz" fill="#fff2b8" stroke={INK} />
      <rect x="226" y="306" width="346" height="64" rx="8" fill="#f3f6fa" stroke={LINE} strokeWidth="1.2" />
      <circle cx="256" cy="338" r="17" fill="#eef0f4" stroke={LINE} strokeWidth="1.6" />
      <g className="da-badge-on">
        <circle cx="256" cy="338" r="17" fill={MARK} stroke={INK} strokeWidth="1.6" />
        <path d="M249 338 l5 6 l10 -12" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {sparks.map(([x1, y1, x2, y2], i) => <line className="da-spark" key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={ORANGE} strokeWidth="2.4" strokeLinecap="round" />)}
      <g className="da-claim">
        <rect x="286" y="325" width="150" height="26" rx="13" fill={BLUE} stroke={BLUE} strokeWidth="1.4" />
        <text x="361" y="342.3" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">Claim certificate</text>
      </g>
      <rect x="450" y="332" width="100" height="7" rx="3.5" fill={GREY} />
      <rect x="450" y="346" width="64" height="5" rx="2.5" fill="#e0e8f2" />
    </>
  )
}

function MyAssessment() {
  return (
    <>
      <Chrome title="My Assessment" />
      <Panel x={12} y={72} w={400} h={316} title="Your skills test" />
      {Array.from({ length: 8 }, (_, i) => <circle className="da-pop" key={i} cx={28 + i * 20} cy={110} r="6" fill={i < 3 ? BLUE : TRACK} />)}
      <rect x="24" y="132" width="360" height="9" rx="4.5" fill={INK} opacity="0.75" />
      <rect x="24" y="148" width="290" height="7" rx="3.5" fill={GREY} />
      {[0, 1, 2, 3].map((i) => (
        <g className="da-slide" key={i}>
          <rect className={`da-ob da-ob${i}`} x="24" y={172 + i * 44} width="376" height="36" rx="8" fill={i === 1 ? '#e3f0ff' : '#f6f8fb'} stroke={i === 1 ? BLUE : LINE} strokeWidth={i === 1 ? 2 : 1.2} />
          <circle className={`da-oc da-oc${i}`} cx="44" cy={190 + i * 44} r="8" fill="#fff" stroke={i === 1 ? BLUE : '#aab8cb'} strokeWidth="2" />
          {(i === 1 || i === 2) && <circle className={`da-od da-od${i}`} cx="44" cy={190 + i * 44} r="4" fill={BLUE} />}
          <rect x="62" y={186 + i * 44} width={250 - i * 28} height="7" rx="3.5" fill={GREY} />
        </g>
      ))}
      <g className="da-submit">
        <rect x="24" y="350" width="150" height="26" rx="13" fill={BLUE} stroke={BLUE} strokeWidth="1.4" />
        <text x="99" y="367.3" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">Submit answers</text>
      </g>
      <Panel x={424} y={72} w={164} h={146} title="Time left" />
      <Ring cx={506} cy={152} r={30} to={0.62} color={ORANGE} timer />
      <circle cx="506" cy="152" r="2.5" fill={INK} />
      <Panel x={424} y={230} w={164} h={158} title="Your result" />
      <Ring cx={506} cy={312} r={32} to={0.78} color={GREEN} w={10} late />
      <rect x="464" y="358" width="84" height="6" rx="3" fill="#e0e8f2" />
    </>
  )
}

function Workflows() {
  return (
    <>
      <Chrome title="Workflows" />
      <Panel x={12} y={72} w={170} h={316} title="Recommended" />
      {[0, 1, 2].map((i) => (
        <g className="da-slide" key={i}>
          <rect x="22" y={106 + i * 70} width="150" height="60" rx="8" fill="#f3f6fa" stroke={LINE} strokeWidth="1.2" />
          <rect x="32" y={118 + i * 70} width={104 - i * 12} height="8" rx="4" fill={GREY} />
          <rect x="32" y={132 + i * 70} width="80" height="5" rx="2.5" fill="#e0e8f2" />
          <rect x="32" y={144 + i * 70} width="44" height="14" rx="7" fill="#eef0f4" stroke={LINE} strokeWidth="1" />
          <text x="54" y={154.5 + i * 70} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#5d7088">Draft</text>
        </g>
      ))}
      <Panel x={194} y={72} w={394} h={190} title="Automation" />
      {[['Trigger', 210], ['Conditions', 341], ['Steps', 472]].map(([t, x], i) => (
        <g className="da-tile" key={t as string}>
          <rect className={`da-nr da-nr${i}`} x={x as number} y="112" width="96" height="58" rx="10" fill="#fff" stroke={INK} strokeWidth="2" />
          <text x={(x as number) + 48} y="138" textAnchor="middle" fontSize="12" fontWeight="800" fill={INK}>{t}</text>
          <rect x={(x as number) + 24} y="148" width="48" height="5" rx="2.5" fill={GREY} />
        </g>
      ))}
      <path className="da-draw" d="M308 141 L337 141 M331 135 L338 141 L331 147" pathLength={1} strokeDasharray="1" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path className="da-draw" d="M439 141 L468 141 M462 135 L469 141 L462 147" pathLength={1} strokeDasharray="1" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <Pill x={448} y={180} w={124} h={22} text="Needs approval" fill="#fff2e0" stroke={ORANGE} color="#a8650a" size={10.5} />
      <Pill className="da-try" x={210} y={222} w={130} h={26} text="Try on a record" stroke={BLUE} color={BLUE} size={11.5} />
      <g className="da-switch">
        <rect className="da-sw" x="350" y="222" width="90" height="26" rx="13" fill={BLUE} stroke={BLUE} strokeWidth="1.4" />
        <text className="da-sw-off" x="395" y="239.3" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">Switch on</text>
        <text className="da-sw-on" x="395" y="239.3" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff">On</text>
      </g>
      <Panel x={194} y={274} w={394} h={114} title="Run history" />
      {[GREEN, GREEN, ORANGE].map((c, i) => (
        <g className="da-slide" key={i}>
          <circle cx="212" cy={314 + i * 24} r="5" fill={c} />
          <rect x="226" y={310 + i * 24} width={176 - i * 20} height="7" rx="3.5" fill={GREY} />
          <rect x="506" y={308 + i * 24} width="64" height="12" rx="6" fill="#eef0f4" />
        </g>
      ))}
    </>
  )
}

const LABEL: Record<TourIllustration, string> = {
  'intelligence-findings': 'Illustrative sample of the Intelligence screen: the management domains and findings, each with its evidence, the data behind it and a link to the module.',
  'task-dashboard': 'Illustrative sample of the task dashboard: four headline tiles, a board by status and the team workload.',
  'agent-dashboard': 'Illustrative sample of the agent dashboard: headline tiles, daily runs with failures marked and the recent runs.',
  'agent-analytics': 'Illustrative sample of agent analytics: a daily trend, the run outcomes and a table per agent.',
  'agent-reflection': 'Illustrative sample of the reflection screen: failure patterns and the suggestions to review.',
  'talent-dashboard': 'Illustrative sample of the talent dashboard: headline tiles, the hiring pipeline, onboarding progress, action items and recent activity.',
  'recruitment-board': 'Illustrative sample of recruitment: job openings with a careers page and a candidate board by stage.',
  'my-capability': 'Illustrative sample of My Capability: the skills a role needs against your own levels, courses for the gaps, a self-rating and how your capability changed.',
  'my-learning': 'Illustrative sample of My Learning: your courses with progress and a course player with notes, discussion, a quiz and a certificate.',
  'my-assessment': 'Illustrative sample of My Assessment: a skills test with multiple-choice answers, a countdown and a result.',
  'workflows': 'Illustrative sample of Workflows: recommended automations saved as drafts, a trigger, conditions and steps, a step that needs approval, and a run history.',
}

export function DashArt({ kind }: { kind: TourIllustration }) {
  return (
    <svg className="da" data-kind={kind} viewBox="0 0 600 400" preserveAspectRatio="xMidYMid meet" role="img" aria-label={LABEL[kind]}>
      {kind === 'task-dashboard' && <TaskDashboard />}
      {kind === 'intelligence-findings' && <IntelligenceFindings />}
      {kind === 'talent-dashboard' && <TalentDashboard />}
      {kind === 'recruitment-board' && <RecruitmentBoard />}
      {kind === 'my-capability' && <MyCapability />}
      {kind === 'my-learning' && <MyLearning />}
      {kind === 'my-assessment' && <MyAssessment />}
      {kind === 'workflows' && <Workflows />}
      {kind === 'agent-dashboard' && <AgentDashboard />}
      {kind === 'agent-analytics' && <AgentAnalytics />}
      {kind === 'agent-reflection' && <AgentReflection />}
      {/* the pointer that performs the module's main action (hidden until its turn, see buildDashArt) */}
      <circle className="da-ripple" cx="0" cy="0" r="12" fill="none" stroke={BLUE} strokeWidth="2.6" opacity="0" />
      <g className="da-cursor" opacity="0">
        <path d="M0 0 L0 18 L4.8 13.8 L7.8 20.6 L10.8 19.2 L7.8 12.8 L14 12.6 Z" fill="#fff" stroke={INK} strokeWidth="1.7" strokeLinejoin="round" />
      </g>
    </svg>
  )
}

/* ------------------------------------------------------------------------------------------------------------------------------------------------ */
/* the animation                                                                                                                                      */

type Pt = [number, number]
type Els = Element[]
interface Act {
  /** Where the pointer clicks (viewBox units). */
  to: Pt
  /** What the picture does when the click lands (time = the click). */
  react: (t: number) => void
  /** Drag instead of a plain click: the pointer takes `items` along to `drag.to` and lets go. */
  drag?: { to: Pt; items: Els; lift?: (t: number) => void; drop?: (t: number) => void }
  /** Seconds to wait before the next action (default 0.45). */
  after?: number
}
interface Ctx { tl: gsap.core.Timeline; s: (cls: string) => Els; t0: number }

const EASE = 'power2.out'

/** A short press: the element dips and springs back. */
const press = (tl: gsap.core.Timeline, el: Els, t: number, to = 0.94) => {
  if (!el.length) return
  tl.to(el, { scale: to, duration: 0.08, ease: 'power1.in', transformOrigin: '50% 50%' }, t)
  tl.to(el, { scale: 1, duration: 0.28, ease: 'back.out(3)' }, t + 0.08)
}
/** Light an outline (a tile, a card, a node) and optionally let it go again. */
const outline = (tl: gsap.core.Timeline, el: Els, t: number, on: boolean, color = BLUE) => {
  if (!el.length) return
  tl.to(el, { stroke: on ? color : INK, strokeWidth: on ? 3 : 2, duration: 0.18, ease: EASE }, t)
}

/**
 * Runs one pointer: it appears, glides to each target on a curved path (x and y use different eases), presses, leaves a ripple and lets the picture react.
 * Returns the time at which the pointer has left. Everything is a tween on the paused timeline, so the state at any time is the same however it is reached.
 */
function pointer(c: Ctx, start: Pt, acts: Act[]): number {
  const { tl, s, t0 } = c
  const cur = s('.da-cursor'), rip = s('.da-ripple')
  if (!cur.length) return t0
  tl.set(cur, { autoAlpha: 0, x: start[0], y: start[1] }, 0)
  tl.set(rip, { autoAlpha: 0, scale: 0.3, transformOrigin: '50% 50%' }, 0)
  tl.to(cur, { autoAlpha: 1, duration: 0.25, ease: EASE }, t0)
  let t = t0 + 0.1
  let from = start
  const glide = (to: Pt, at: number, items: Els = []) => {
    const dur = Math.min(0.9, 0.45 + Math.hypot(to[0] - from[0], to[1] - from[1]) / 700)
    tl.to(cur, { x: to[0], duration: dur, ease: 'power2.inOut' }, at)
    tl.to(cur, { y: to[1], duration: dur, ease: 'power3.inOut' }, at)
    if (items.length) {
      tl.to(items, { x: `+=${to[0] - from[0]}`, duration: dur, ease: 'power2.inOut' }, at)
      tl.to(items, { y: `+=${to[1] - from[1]}`, duration: dur, ease: 'power3.inOut' }, at)
    }
    from = to
    return at + dur
  }
  const click = (to: Pt, at: number) => {
    tl.to(cur, { scale: 0.84, duration: 0.09, ease: 'power1.in', transformOrigin: '0 0' }, at)
    tl.to(cur, { scale: 1, duration: 0.22, ease: 'back.out(3)' }, at + 0.09)
    tl.set(rip, { x: to[0], y: to[1], scale: 0.3, autoAlpha: 0.9 }, at + 0.04)
    tl.to(rip, { scale: 2.3, duration: 0.5, ease: EASE }, at + 0.04)
    tl.to(rip, { autoAlpha: 0, duration: 0.35, ease: 'power1.in' }, at + 0.2)
  }
  for (const a of acts) {
    const tc = glide(a.to, t)
    click(a.to, tc)
    a.react(tc + 0.06)
    t = tc + 0.3
    if (a.drag) {
      a.drag.lift?.(t)
      const te = glide(a.drag.to, t + 0.12, a.drag.items)
      click(a.drag.to, te)
      a.drag.drop?.(te + 0.04)
      t = te + 0.3
    }
    t += a.after ?? 0.45
  }
  tl.to(cur, { autoAlpha: 0, duration: 0.3, ease: 'power1.in' }, t)
  return t + 0.3
}

/** A data refresh: the bars dip and grow again (a window or a filter was changed). */
const regrow = (tl: gsap.core.Timeline, el: Els, t: number, axis: 'x' | 'y') => {
  if (!el.length) return
  const k = axis === 'x' ? 'scaleX' : 'scaleY'
  tl.to(el, { [k]: 0.5, duration: 0.2, ease: 'power2.in' }, t)
  tl.to(el, { [k]: 1, duration: 0.7, stagger: 0.04, ease: 'power3.out' }, t + 0.2)
}
/** Something that was hidden until the action arrives. */
const reveal = (tl: gsap.core.Timeline, el: Els, t: number, from: gsap.TweenVars = { y: -14 }, stagger = 0.12) => {
  if (!el.length) return
  tl.set(el, { autoAlpha: 0 }, 0)
  tl.fromTo(el, { autoAlpha: 0, ...from }, { autoAlpha: 1, x: 0, y: 0, scale: 1, duration: 0.45, stagger, ease: 'back.out(1.6)', immediateRender: false }, t)
}

const INTERACT: Record<TourIllustration, (c: Ctx) => number> = {
  // the four headline counts each open their own view: the pointer clicks two of them and the tile lights
  'task-dashboard': (c) => {
    const { tl, s } = c
    const box = (i: number) => s(`.da-t${i} .da-box`)
    return pointer(c, [570, 340], [
      { to: [70, 120], react: (t) => { outline(tl, box(0), t, true); press(tl, s('.da-t0'), t, 0.96) } },
      { to: [372, 120], react: (t) => { outline(tl, box(0), t, false); outline(tl, box(2), t, true, CORAL); press(tl, s('.da-t2'), t, 0.96) } },
    ])
  },
  // a finding's link opens its module
  'intelligence-findings': (c) => {
    const { tl, s } = c
    return pointer(c, [570, 380], [
      { to: [527, 195], react: (t) => { press(tl, s('.da-btn0'), t); outline(tl, s('.da-cardbox0'), t, true) } },
      { to: [527, 355], react: (t) => { press(tl, s('.da-btn1'), t); outline(tl, s('.da-cardbox0'), t, false); outline(tl, s('.da-cardbox1'), t, true) } },
    ])
  },
  // the window is switched: the daily bars dip and grow again
  'agent-dashboard': (c) => {
    const { tl, s } = c
    return pointer(c, [300, 250], [{ to: [528, 51], react: (t) => { press(tl, s('.da-sel'), t, 0.95); regrow(tl, s('.da-growy'), t + 0.1, 'y') } }])
  },
  // a longer window: the trend line is drawn again
  'agent-analytics': (c) => {
    const { tl, s } = c
    return pointer(c, [300, 200], [{
      to: [530, 51],
      react: (t) => {
        press(tl, s('.da-sel'), t, 0.95)
        tl.to(s('.da-draw'), { strokeDashoffset: 1, duration: 0.25, ease: 'power2.in' }, t + 0.1)
        tl.to(s('.da-draw'), { strokeDashoffset: 0, duration: 1.0, ease: 'power1.inOut' }, t + 0.4)
        tl.to(s('.da-pop'), { scale: 0.3, duration: 0.2, ease: 'power2.in' }, t + 0.1)
        tl.to(s('.da-pop'), { scale: 1, duration: 0.3, stagger: 0.05, ease: 'back.out(2)' }, t + 0.7)
      },
    }])
  },
  // Run New Analysis turns the failure patterns into suggestions
  'agent-reflection': (c) => {
    const { tl, s } = c
    return pointer(c, [300, 330], [{
      to: [518, 52],
      react: (t) => {
        press(tl, s('.da-run'), t, 0.95)
        tl.to(s('.da-empty'), { autoAlpha: 0, duration: 0.25, ease: 'power1.in' }, t + 0.1)
        reveal(tl, s('.da-late'), t + 0.35, { x: 26 }, 0.18)
      },
      after: 0.9,
    }])
  },
  // a filter is set: the pipeline is counted again
  'talent-dashboard': (c) => {
    const { tl, s } = c
    return pointer(c, [330, 330], [{
      to: [353, 51],
      react: (t) => {
        tl.to(s('.da-f0 rect'), { fill: '#e3f0ff', stroke: BLUE, duration: 0.2, ease: EASE }, t)
        press(tl, s('.da-f0'), t, 0.95)
        regrow(tl, s('.da-pipe'), t + 0.15, 'x')
      },
    }])
  },
  // a candidate is dragged from Screened to Assessment
  'recruitment-board': (c) => {
    const { tl, s } = c
    const card = s('.da-drag')
    return pointer(c, [560, 360], [{
      to: [277, 156],
      react: () => undefined,
      drag: {
        to: [344, 246],
        items: card,
        lift: (t) => { tl.to(card, { scale: 1.07, rotation: 3, duration: 0.18, ease: EASE, transformOrigin: '50% 50%' }, t) },
        drop: (t) => { tl.to(card, { scale: 1, rotation: 0, duration: 0.3, ease: 'back.out(2.4)' }, t) },
      },
    }])
  },
  // the self-rating moves from one level to the next
  'my-capability': (c) => {
    const { tl, s } = c
    return pointer(c, [560, 300], [{
      to: [528, 122],
      react: (t) => {
        tl.to(s('.da-rate2'), { fill: '#fff', stroke: LINE, duration: 0.2, ease: EASE }, t)
        tl.to(s('.da-rate3'), { fill: BLUE, stroke: BLUE, duration: 0.2, ease: EASE }, t)
        tl.to(s('.da-rate3'), { scale: 1.25, duration: 0.12, ease: 'power1.out', transformOrigin: '50% 50%' }, t)
        tl.to(s('.da-rate3'), { scale: 1, duration: 0.3, ease: 'back.out(3)' }, t + 0.12)
      },
    }])
  },
  // the certificate is claimed
  'my-learning': (c) => {
    const { tl, s } = c
    const sparks = s('.da-spark')
    tl.set(sparks, { autoAlpha: 0, scale: 0.4, transformOrigin: '50% 50%' }, 0)
    return pointer(c, [560, 300], [{
      to: [361, 338],
      react: (t) => {
        press(tl, s('.da-claim'), t, 0.96)
        reveal(tl, s('.da-badge-on'), t + 0.05, { scale: 0.3 }, 0)
        tl.set(s('.da-badge-on'), { transformOrigin: '50% 50%' }, 0)
        tl.to(sparks, { autoAlpha: 1, scale: 1.1, duration: 0.2, ease: 'power2.out', stagger: 0.02 }, t + 0.15)
        tl.to(sparks, { autoAlpha: 0, scale: 1.5, duration: 0.4, ease: 'power1.in' }, t + 0.38)
      },
      after: 0.7,
    }])
  },
  // an answer is chosen, the test is submitted, the result is drawn; the countdown keeps running
  'my-assessment': (c) => {
    const { tl, s } = c
    const timer = s('.da-timer')
    tl.set(s('.da-od2'), { autoAlpha: 0, scale: 0, transformOrigin: '50% 50%' }, 0)
    tl.set(s('.da-ring-late'), { strokeDashoffset: (_: number, el: Element) => Number(el.getAttribute('data-c') ?? 1) }, 0)
    const cTimer = timer[0] ? Number(timer[0].getAttribute('data-c') ?? 1) : 1
    if (timer.length) tl.to(timer, { strokeDashoffset: cTimer * 0.72, duration: 2.6, ease: 'none' }, c.t0)
    return pointer(c, [560, 120], [
      {
        to: [200, 280],
        react: (t) => {
          tl.to(s('.da-ob1'), { fill: '#f6f8fb', stroke: LINE, strokeWidth: 1.2, duration: 0.2, ease: EASE }, t)
          tl.to(s('.da-oc1'), { stroke: '#aab8cb', duration: 0.2, ease: EASE }, t)
          tl.to(s('.da-od1'), { scale: 0, autoAlpha: 0, duration: 0.2, transformOrigin: '50% 50%', ease: 'power2.in' }, t)
          tl.to(s('.da-ob2'), { fill: '#e3f0ff', stroke: BLUE, strokeWidth: 2, duration: 0.2, ease: EASE }, t)
          tl.to(s('.da-oc2'), { stroke: BLUE, duration: 0.2, ease: EASE }, t)
          tl.to(s('.da-od2'), { scale: 1, autoAlpha: 1, duration: 0.3, ease: 'back.out(3)' }, t + 0.05)
        },
      },
      {
        to: [99, 363],
        react: (t) => {
          press(tl, s('.da-submit'), t, 0.95)
          tl.to(s('.da-ring-late'), { strokeDashoffset: (_: number, el: Element) => Number(el.getAttribute('data-to') ?? 0), duration: 1.0, ease: EASE }, t + 0.15)
        },
        after: 0.9,
      },
    ])
  },
  // a dry run lights the trigger, the conditions and the steps in turn; then the automation is switched on
  'workflows': (c) => {
    const { tl, s } = c
    tl.set(s('.da-sw-on'), { autoAlpha: 0 }, 0)
    return pointer(c, [560, 330], [
      {
        to: [275, 235],
        react: (t) => {
          press(tl, s('.da-try'), t, 0.95)
          ;[0, 1, 2].forEach((i) => { outline(tl, s(`.da-nr${i}`), t + 0.2 + i * 0.32, true); outline(tl, s(`.da-nr${i}`), t + 0.2 + i * 0.32 + 0.3, false) })
        },
        after: 1.1,
      },
      {
        to: [395, 235],
        react: (t) => {
          press(tl, s('.da-switch'), t, 0.95)
          tl.to(s('.da-sw'), { fill: GREEN, stroke: GREEN, duration: 0.25, ease: EASE }, t)
          tl.to(s('.da-sw-off'), { autoAlpha: 0, duration: 0.15 }, t)
          tl.to(s('.da-sw-on'), { autoAlpha: 1, duration: 0.2 }, t + 0.1)
        },
      },
    ])
  },
}

/**
 * The animation of every drawn dashboard inside one Features group, added to the slide's paused timeline. `scope` is the group's selector. First the build (tiles fade
 * up, bars and progress fill, a line is drawn, cards drop or slide in, points pop), then a pointer performs the module's action on each picture in turn.
 * A class is animated only if some picture in the group has it (an empty GSAP selector warns). Returns the time at which the last tween ends.
 */
export function buildDashArt(tl: gsap.core.Timeline, q: gsap.utils.SelectorFunc, scope: string, at: number): number {
  const on = (cls: string) => { const els = q(`${scope} .da ${cls}`); return els.length ? els : null }
  const ease = 'power2.out'
  const tile = on('.da-tile'); if (tile) tl.fromTo(tile, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.1, ease }, at)
  const fillx = on('.da-fillx'); if (fillx) tl.fromTo(fillx, { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.7, stagger: 0.07, ease }, at + 0.3)
  const growy = on('.da-growy'); if (growy) tl.fromTo(growy, { scaleY: 0, transformOrigin: '50% 100%' }, { scaleY: 1, duration: 0.6, stagger: 0.045, ease }, at + 0.5)
  const drop = on('.da-drop'); if (drop) tl.fromTo(drop, { autoAlpha: 0, y: -14 }, { autoAlpha: 1, y: 0, duration: 0.35, stagger: 0.07, ease }, at + 0.5)
  const slide = on('.da-slide'); if (slide) tl.fromTo(slide, { autoAlpha: 0, x: 24 }, { autoAlpha: 1, x: 0, duration: 0.4, stagger: 0.13, ease }, at + 0.5)
  const draw = on('.da-draw'); if (draw) tl.fromTo(draw, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.1, stagger: 0.12, ease: 'power1.inOut' }, at + 0.4)
  const ring = on('.da-ring'); if (ring) ring.forEach((el, i) => { const c = Number(el.getAttribute('data-c') ?? 1); tl.fromTo(el, { strokeDashoffset: c }, { strokeDashoffset: Number(el.getAttribute('data-to') ?? 0), duration: 1.1, ease: 'power2.out' }, at + 0.5 + i * 0.15) })
  const fade = on('.da-fade'); if (fade) tl.fromTo(fade, { autoAlpha: 0 }, { autoAlpha: 0.28, duration: 0.6, ease: 'none' }, at + 1.0)
  const pop = on('.da-pop'); if (pop) tl.fromTo(pop, { autoAlpha: 0, scale: 0.3, transformOrigin: '50% 50%' }, { autoAlpha: 1, scale: 1, duration: 0.3, stagger: 0.07, ease: 'back.out(2)' }, at + 1.0)
  // then each picture's pointer, one after another (no more than one pointer moves at a time inside a group)
  let end = at + 2.2
  const kinds = (q(`${scope} .da`) as Element[]).map((el) => el.getAttribute('data-kind') as TourIllustration | null).filter((k): k is TourIllustration => !!k && k in INTERACT)
  let t0 = at + 2.4
  for (const kind of kinds) {
    const s = (cls: string): Els => q(`${scope} .da[data-kind="${kind}"] ${cls}`) as Els
    end = Math.max(end, INTERACT[kind]({ tl, s, t0 }))
    t0 = end - 0.6
  }
  return end
}
