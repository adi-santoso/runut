import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Check, Copy, FileText, Lightbulb, PenLine, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { api, unwrap, type StatsSummary } from '@/api/client'
import { useFollowUps, useSync } from '@/api/hooks'
import { Dot } from '@/components/badges'
import { useCapture } from '@/components/capture'
import { DayBlock } from '@/components/TimelineDays'
import { Button } from '@/components/ui'
import { boldParts, formatDay, formatMinutes, formatNumber, stripBold, todayISO } from '@/lib'
import { PeriodPicker, ProjectFilter, useParam, usePeriod } from '@/period'

export function Home() {
  const period = usePeriod('sprint')
  const [project, setProject] = useParam('project')
  const projectId = project ? Number(project) : undefined
  const q = { ...period.query, project_id: projectId }
  const { openQuick, openDecision } = useCapture()
  const sync = useSync()

  const stats = useQuery({
    queryKey: ['stats', q],
    enabled: !!period.value,
    queryFn: () => unwrap(api.GET('/stats/summary', { params: { query: q } })),
    placeholderData: (prev) => prev,
  })
  const timeline = useQuery({
    queryKey: ['timeline', 'dash', q],
    enabled: !!period.value,
    queryFn: () => unwrap(api.GET('/timeline', { params: { query: q } })),
    placeholderData: (prev) => prev,
  })
  const s = stats.data
  const p = s?.period

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <PeriodPicker
          value={period.value}
          onChange={period.set}
          badge={
            p && p.kind !== 'custom' && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${p.running ? 'bg-accent/10 text-accent' : 'bg-ok/15 text-ok'}`}>
                {p.running ? 'berjalan' : 'selesai'}
              </span>
            )
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          <ProjectFilter value={project} onChange={setProject} />
          <Button onClick={() => sync.mutate(undefined)} disabled={sync.isPending} title="Tarik review PR terbaru dari GitHub">
            <RefreshCw className={`h-4 w-4 ${sync.isPending ? 'animate-spin' : ''}`} /> Sync PR
          </Button>
          <Link to={`/laporan${window.location.search}`}>
            <Button tabIndex={-1}>
              <FileText className="h-4 w-4" /> Laporan
            </Button>
          </Link>
          <Button variant="primary" onClick={() => openQuick('catat')}>
            <Plus className="h-4 w-4" /> Catat
          </Button>
        </div>
      </header>

      {stats.isError && <p className="card p-5 text-sm text-bad">{(stats.error as Error).message}</p>}
      {s && <Narrative s={s} />}

      <section className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <button
          onClick={() => openQuick('catat')}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg bg-sunken px-3 py-2.5 text-left text-sm text-faint hover:text-muted"
        >
          <PenLine className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">Catat cepat… mis. “Diskusi arsitektur refund QRIS #wawawa @keputusan 45m”</span>
          <kbd className="hidden rounded border border-line px-1.5 text-[11px] sm:block">⌘K</kbd>
        </button>
        <Button onClick={() => openDecision()}>
          <Lightbulb className="h-4 w-4" /> Keputusan teknis
        </Button>
      </section>

      {s && <Kpis s={s} />}

      {s && (
        <section className="grid gap-5 xl:grid-cols-3">
          <DailyChart s={s} />
          <ProjectBars s={s} />
        </section>
      )}

      <section className="grid gap-5 xl:grid-cols-3">
        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Timeline</h2>
            <Link
              to={`/timeline${p ? `?from=${p.from}&to=${p.to < todayISO() ? p.to : todayISO()}` : ''}`}
              className="text-xs font-medium text-accent"
            >
              Lihat semua →
            </Link>
          </div>
          {timeline.data && timeline.data.days.length === 0 && <p className="py-8 text-center text-sm text-faint">Belum ada catatan di periode ini.</p>}
          <ol className="mt-4 space-y-5">
            {timeline.data?.days.slice(0, 4).map((d, i) => <DayBlock key={d.date} day={d} compact openPrs={i === 0} />)}
          </ol>
        </div>
        <div className="space-y-5">
          <LatestDecisions query={q} />
          <FollowUps />
          {s && <CategoryBar s={s} />}
        </div>
      </section>
    </div>
  )
}

function Narrative({ s }: { s: StatsSummary }) {
  const [mode, setMode] = useState<'personal' | 'management'>('personal')
  const [copied, setCopied] = useState(false)
  const text = s.narrative[mode]
  const copy = async () => {
    await navigator.clipboard.writeText(stripBold(text))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  let first = true
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
          <Sparkles className="h-4 w-4" /> Ringkasan {s.period.kind === 'sprint' ? 'sprint' : s.period.kind === 'month' ? 'bulan' : 'periode'}
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <div className="inline-flex rounded-lg border border-line bg-sunken/60 p-0.5" role="tablist">
            {(['personal', 'management'] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                className={`rounded-md px-2.5 py-1 ${mode === m ? 'bg-surface font-medium text-ink shadow-sm' : 'text-muted'}`}>
                {m === 'personal' ? 'Pribadi' : 'Manajemen'}
              </button>
            ))}
          </div>
          <button onClick={copy} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-muted hover:text-ink">
            {copied ? <><Check className="h-3.5 w-3.5 text-ok" /> Tersalin</> : <><Copy className="h-3.5 w-3.5" /> Salin</>}
          </button>
        </div>
      </div>
      <p className="mt-3 max-w-4xl text-[17px] leading-relaxed sm:text-lg">
        {boldParts(text).map((part, i) => {
          if (!part.bold) return <span key={i}>{part.text}</span>
          const cls = first ? 'font-semibold text-accent' : 'font-semibold'
          first = false
          return <b key={i} className={cls}>{part.text}</b>
        })}
      </p>
    </section>
  )
}

function Kpis({ s }: { s: StatsSummary }) {
  const pr = s.pull_requests
  const prev = s.previous
  const pct = pr.total ? Math.round((pr.approved_direct / pr.total) * 100) : 0
  let delta: React.ReactNode = null
  if (prev && prev.pull_requests > 0 && !s.period.running) {
    const d = Math.round(((pr.total - prev.pull_requests) / prev.pull_requests) * 100)
    delta = <span className={`text-xs font-medium ${d >= 0 ? 'text-ok' : 'text-bad'}`}>{d >= 0 ? '▲' : '▼'} {Math.abs(d)}%</span>
  }
  const highlight = s.by_category.filter((c) => /analisa|incident|arsitektur/i.test(c.name)).reduce((n, c) => n + c.activities, 0)
  const topCats = s.by_category.slice(0, 2).map((c) => `${c.activities} ${c.name.toLowerCase()}`).join(' · ')
  return (
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-5">
      <Kpi label="PR direview" value={pr.total} extra={delta}
        sub={prev ? `vs ${prev.pull_requests} di ${prev.period.label} · ${pr.projects} project` : `${pr.projects} project`} />
      <div className="card p-4">
        <div className="text-xs font-medium text-muted">Langsung approve</div>
        <div className="mt-2 flex items-center gap-3">
          <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90" aria-hidden>
            <circle cx="18" cy="18" r="15.915" fill="none" stroke="rgb(var(--sunken))" strokeWidth="4" />
            {pr.total > 0 && <circle cx="18" cy="18" r="15.915" fill="none" stroke="rgb(var(--accent))" strokeWidth="4" strokeDasharray={`${pct} ${100 - pct}`} strokeLinecap="round" />}
          </svg>
          <span className="text-3xl font-semibold tabular-nums">{pct}%</span>
        </div>
        <div className="mt-1 text-xs text-faint">{pr.approved_direct} dari {pr.total} PR · <span title="Hanya di ringkasan & laporan pribadi">🔒 pribadi</span></div>
      </div>
      <Kpi label="Perlu revisi" value={pr.needed_revision}
        sub={pr.needed_revision === 0 ? 'semua approve tanpa revisi' : pr.waiting_author > 0 ? `${pr.waiting_author} menunggu perbaikan author` : 'semua sudah approve'} />
      <Kpi label="Keputusan teknis" value={s.decisions.total} sub={highlight ? `+ ${highlight} analisa/insiden/arsitektur` : 'catat lewat ⌘K @keputusan'} />
      <Kpi label="Kegiatan lain" value={s.activities.total} className="col-span-2 xl:col-span-1"
        sub={[topCats, s.activities.minutes ? formatMinutes(s.activities.minutes) : ''].filter(Boolean).join(' · ') || 'belum ada'} />
    </section>
  )
}

function Kpi({ label, value, sub, extra, className = '' }: { label: string; value: number; sub: string; extra?: React.ReactNode; className?: string }) {
  return (
    <div className={`card p-4 ${className}`}>
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums">{formatNumber(value)}</span>
        {extra}
      </div>
      <div className="mt-1 truncate text-xs text-faint" title={sub}>{sub}</div>
    </div>
  )
}

/** Batang bertumpuk per hari: review PR (aksen) + kegiatan & keputusan (aksen kedua). */
function DailyChart({ s }: { s: StatsSummary }) {
  const nav = useNavigate()
  const today = todayISO()
  const max = Math.max(5, ...s.daily.map((d) => d.pull_requests + d.activities + d.decisions))
  const top = Math.ceil(max / 5) * 5
  const ticks = [top, (top * 2) / 3, top / 3, 0].map((t) => Math.round(t))
  return (
    <div className="card p-5 xl:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Aktivitas per hari</h2>
          <p className="text-xs text-faint">klik batang untuk membuka timeline hari itu</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent" />Review PR</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent2" />Kegiatan & keputusan</span>
        </div>
      </div>
      <div className="relative mt-6 h-52">
        <div className="absolute inset-0 flex flex-col justify-between text-[10px] text-faint" aria-hidden>
          {ticks.map((t) => (
            <div key={t} className="flex items-center gap-2"><span className="w-5 text-right tabular-nums">{t}</span><div className="h-px flex-1 bg-line" /></div>
          ))}
        </div>
        <div className="absolute inset-y-0 left-7 right-0 flex items-end justify-around gap-1.5 pb-[6px]">
          {s.daily.map((d) => {
            const other = d.activities + d.decisions
            const future = d.date > today
            const label = `${formatDay(d.date)} · ${d.pull_requests} PR${other ? ` · ${other} kegiatan/keputusan` : ''}`
            return (
              <button
                key={d.date}
                onClick={() => nav(`/timeline?from=${d.date}&to=${d.date}`)}
                disabled={future}
                title={label}
                aria-label={label}
                className="group relative flex h-full max-w-[44px] flex-1 flex-col justify-end disabled:cursor-default"
              >
                {(d.pull_requests > 0 || other > 0) && (
                  <span className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[10px] text-bg opacity-0 group-hover:opacity-100">
                    {d.pull_requests} PR{other ? ` + ${other}` : ''}
                  </span>
                )}
                {other > 0 && <span className="w-full rounded-t-[3px] bg-accent2 group-hover:opacity-80" style={{ height: `${(other / top) * 100}%` }} />}
                {d.pull_requests > 0 && (
                  <span className={`w-full bg-accent group-hover:opacity-80 ${other ? '' : 'rounded-t-[3px]'}`} style={{ height: `${(d.pull_requests / top) * 100}%` }} />
                )}
                {future && <span className="h-0.5 w-full rounded bg-line" />}
              </button>
            )
          })}
        </div>
      </div>
      <div className="ml-7 mt-2 flex justify-around gap-1.5 text-[11px] text-faint">
        {s.daily.map((d, i) => {
          const dt = new Date(d.date + 'T00:00:00')
          const newWeek = i > 0 && dt.getDay() === 1
          return (
            <span key={d.date} className={`max-w-[44px] flex-1 text-center ${newWeek ? 'border-l border-line' : ''} ${d.date === today ? 'font-semibold text-accent' : ''}`}>
              {dt.toLocaleDateString('id-ID', { weekday: 'short' })}<br />
              <b className="font-medium text-muted">{dt.getDate()}</b>
            </span>
          )
        })}
      </div>
    </div>
  )
}

function ProjectBars({ s }: { s: StatsSummary }) {
  const rows = s.by_project.filter((p) => p.pull_requests > 0)
  const max = Math.max(1, ...rows.map((p) => p.pull_requests))
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">PR per project</h2>
        <span className="text-xs text-faint">{s.pull_requests.total} PR</span>
      </div>
      {rows.length === 0 && <p className="py-8 text-center text-sm text-faint">Belum ada PR.</p>}
      <ul className="mt-4 space-y-3">
        {rows.slice(0, 8).map((p, i) => (
          <li key={p.name}>
            <div className="flex justify-between text-[13px]"><span className="truncate">{p.name}</span><span className="tabular-nums text-muted">{p.pull_requests}</span></div>
            <div className="mt-1.5 h-2 rounded-full bg-sunken">
              <div className="h-2 rounded-full bg-accent" style={{ width: `${(p.pull_requests / max) * 100}%`, opacity: Math.max(0.35, 1 - i * 0.1) }} />
            </div>
          </li>
        ))}
        {rows.length > 8 && <li className="text-xs text-faint">+ {rows.length - 8} project lain ({rows.slice(8).reduce((n, p) => n + p.pull_requests, 0)} PR)</li>}
      </ul>
    </div>
  )
}

function LatestDecisions({ query }: { query: Record<string, unknown> }) {
  const { openDecision } = useCapture()
  const list = useQuery({
    queryKey: ['decisions', 'dash', query],
    queryFn: () => unwrap(api.GET('/decisions', { params: { query: { ...query, per_page: 2 } } })),
  })
  const items = list.data?.items ?? []
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Keputusan teknis</h2>
        <button onClick={() => openDecision()} className="text-xs font-medium text-accent">+ Catat</button>
      </div>
      {items.length === 0 && <p className="mt-3 text-sm text-faint">Belum ada di periode ini.</p>}
      {items.map((d) => (
        <button key={d.id} onClick={() => openDecision(d)} className="mt-4 block w-full rounded-lg border border-line p-3.5 text-left hover:bg-sunken/40">
          <div className="flex items-center gap-2 text-[11px] text-faint"><span>{formatDay(d.date)}</span>{d.project_name && <>·<span>{d.project_name}</span></>}</div>
          <h3 className="mt-1.5 text-sm font-semibold leading-snug">{d.title}</h3>
          <dl className="mt-2 space-y-1 text-xs">
            {([['Konteks', d.context], ['Keputusan', d.decision], ['Alasan', d.rationale]] as const).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className="w-16 shrink-0 text-faint">{k}</dt><dd className="line-clamp-2 text-muted">{v}</dd></div>
            ))}
          </dl>
        </button>
      ))}
    </div>
  )
}

function FollowUps() {
  const f = useFollowUps()
  const { openPr, openActivity } = useCapture()
  const today = todayISO()
  const todos = f.data?.open_todos ?? []
  const prs = f.data?.waiting_prs ?? []
  return (
    <div className="card p-5">
      <h2 className="text-base font-semibold">Perlu tindak lanjut</h2>
      <ul className="mt-3 space-y-2.5 text-sm">
        {prs.map((p) => (
          <li key={p.id}>
            <button onClick={() => openPr(p.id)} className="flex w-full items-start gap-3 text-left hover:text-accent">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-warn" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.project_name ?? p.repo} #{p.number} · {p.title}</span>
                <span className="block text-xs text-faint">Request changes · {formatDay(p.review_date)} · menunggu {p.author_login ?? 'author'}</span>
              </span>
            </button>
          </li>
        ))}
        {todos.slice(0, 5).map((a) => {
          const late = a.deadline && a.deadline < today
          return (
            <li key={a.id}>
              <button onClick={() => openActivity({ editing: a })} className="flex w-full items-start gap-3 text-left hover:text-accent">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${late ? 'bg-bad' : 'bg-accent2'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{a.title}</span>
                  <span className={`block text-xs ${late ? 'text-bad' : 'text-faint'}`}>
                    Todo{a.deadline ? ` · deadline ${formatDay(a.deadline)}${late ? ' (lewat)' : ''}` : ''}{a.project_name ? ` · ${a.project_name}` : ''}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
        {todos.length > 5 && <li className="pl-5 text-xs"><Link to="/todo" className="text-accent">+ {todos.length - 5} todo lainnya →</Link></li>}
        {f.data && prs.length === 0 && todos.length === 0 && (
          <li className="flex items-start gap-3 text-muted"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ok" />Semua beres — tidak ada todo atau PR yang menunggu.</li>
        )}
      </ul>
    </div>
  )
}

function CategoryBar({ s }: { s: StatsSummary }) {
  const cats = s.by_category
  const total = cats.reduce((n, c) => n + c.activities, 0)
  return (
    <div className="card p-5">
      <h2 className="text-base font-semibold">Kategori kegiatan</h2>
      {total === 0 ? (
        <p className="mt-3 text-sm text-faint">Belum ada kegiatan selain review PR.</p>
      ) : (
        <>
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-sunken">
            {cats.map((c) => (
              <div key={c.category_id} className={c.color ? '' : 'bg-faint'} style={{ width: `${(c.activities / total) * 100}%`, background: c.color ?? undefined }} title={`${c.name} ${c.activities}`} />
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {cats.map((c) => (
              <span key={c.category_id} className="flex items-center gap-1.5"><Dot color={c.color} />{c.name} {c.activities}{c.minutes ? ` · ${formatMinutes(c.minutes)}` : ''}</span>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
