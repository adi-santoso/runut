import { useId, useState } from 'react'
import { ChevronDown, GitPullRequest, Lightbulb } from 'lucide-react'
import type { PullRequest, TimelineDay } from '@/api/client'
import { formatLong, formatDay } from '@/lib'
import { ActivityList } from './ActivityList'
import { ResultBadge } from './badges'
import { Collapse } from './Collapse'
import { useCapture } from './capture'
import { decisionStatusLabel } from './DecisionForm'

/** Satu hari di timeline: kegiatan, keputusan teknis, lalu review PR yang dikelompokkan per project. */
export function DayBlock({ day, compact, openPrs }: { day: TimelineDay; compact?: boolean; openPrs?: boolean }) {
  const total = day.activities.length + day.pull_requests.length + day.decisions.length
  return (
    <li id={`hari-${day.date}`} className="scroll-mt-6">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-faint">
        {compact ? formatDay(day.date) : formatLong(day.date)}
        <span className="h-px flex-1 bg-line" />
        {!compact && <span className="font-normal normal-case tracking-normal">{total} catatan</span>}
      </div>
      <div className="space-y-2">
        {day.decisions.map((d) => <DecisionRow key={d.id} d={d} />)}
        {day.activities.length > 0 && (
          <div className="rounded-lg border border-line px-3">
            <ActivityList items={day.activities} empty="" showDate={false} day={day.date} />
          </div>
        )}
        {day.pull_requests.length > 0 && <PrGroup prs={day.pull_requests} open={openPrs} limit={compact ? 4 : undefined} />}
      </div>
    </li>
  )
}

function DecisionRow({ d }: { d: TimelineDay['decisions'][number] }) {
  const { openDecision } = useCapture()
  return (
    <button onClick={() => openDecision(d)} className="flex w-full items-start gap-3 rounded-lg border border-line px-3 py-2.5 text-left text-sm hover:bg-sunken/50">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-warn/10 text-warn"><Lightbulb className="h-3.5 w-3.5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{d.title}</span>
        <span className="mt-0.5 block text-xs text-muted">
          Keputusan teknis{d.project_name && ` · ${d.project_name}`} · {decisionStatusLabel[d.status]}
          {d.decision && <span className="text-faint"> — {d.decision}</span>}
        </span>
      </span>
    </button>
  )
}

export function PrGroup({ prs, open, limit }: { prs: PullRequest[]; open?: boolean; limit?: number }) {
  const [expanded, setExpanded] = useState(!!open)
  const panelId = useId()
  const { openPr } = useCapture()
  const byProject = new Map<string, number>()
  for (const p of prs) byProject.set(p.project_name ?? 'Tanpa project', (byProject.get(p.project_name ?? 'Tanpa project') ?? 0) + 1)
  const summary = [...byProject.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ')
  const shown = limit ? prs.slice(0, limit) : prs
  return (
    <div className="rounded-lg border border-line bg-sunken/40 px-3 py-2.5">
      <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded((v) => !v)}
        className="flex w-full cursor-pointer items-center gap-3 text-left text-sm">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent/10 text-accent"><GitPullRequest className="h-3.5 w-3.5" /></span>
        <span className="min-w-0 flex-1">
          <b className="font-medium">Review {prs.length} PR</b> <span className="text-muted">· {summary}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-faint transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <Collapse open={expanded} id={panelId}>
      <ul className="mt-2.5 divide-y divide-line border-t border-line text-[13px]">
        {shown.map((p) => (
          <li key={p.id}>
            <button onClick={() => openPr(p.id)} className="flex w-full items-center gap-3 py-2 text-left hover:text-accent">
              <span className="hidden w-28 shrink-0 truncate text-muted sm:block">{p.project_name ?? p.repo}</span>
              <span className="min-w-0 flex-1 truncate">#{p.number} {p.title}</span>
              <span className="hidden shrink-0 text-xs text-faint md:inline">{p.author_login}</span>
              <ResultBadge result={p.result} round={p.review_round} />
            </button>
          </li>
        ))}
        {limit && prs.length > limit && <li className="py-2 text-xs text-faint">+ {prs.length - limit} PR lainnya</li>}
      </ul>
      </Collapse>
    </div>
  )
}
