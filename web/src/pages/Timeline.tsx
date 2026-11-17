import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarSearch } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { useMeta } from '@/api/hooks'
import { DayBlock } from '@/components/TimelineDays'
import { inputBase } from '@/components/ui'
import { PeriodPicker, ProjectFilter, useParam, usePeriod } from '@/period'
import { todayISO } from '@/lib'

/** Menjawab “tanggal X ngapain”: semua catatan per hari. */
export function Timeline() {
  const period = usePeriod('custom')
  const [project, setProject] = useParam('project')
  const [person, setPerson] = useParam('person')
  const meta = useMeta()
  const q = period.query
  const tl = useQuery({
    queryKey: ['timeline', q, project, person],
    enabled: !!period.value,
    queryFn: () =>
      unwrap(api.GET('/timeline', {
        params: { query: { ...q, project_id: project ? Number(project) : undefined, person_id: person ? Number(person) : undefined } },
      })),
    placeholderData: (prev) => prev,
  })
  const days = tl.data?.days ?? []
  const single = q.from && q.from === q.to

  // Datang dari grafik dashboard (?from=X&to=X): gulir ke hari itu.
  useEffect(() => {
    if (single && !tl.isPlaceholderData) document.getElementById(`hari-${q.from}`)?.scrollIntoView({ block: 'start' })
  }, [single, q.from, tl.isPlaceholderData])

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {period.value?.kind === 'custom' && <h1 className="mb-3 text-2xl font-semibold tracking-tight">Timeline</h1>}
          <PeriodPicker value={period.value} onChange={period.set} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-muted">
            <CalendarSearch className="h-4 w-4" />
            <input type="date" className={`${inputBase} w-auto`} max={todayISO()} aria-label="Lompat ke tanggal"
              onChange={(e) => e.target.value && period.set({ kind: 'custom', from: e.target.value, to: e.target.value })} />
          </label>
          <ProjectFilter value={project} onChange={setProject} />
          <select className={`${inputBase} w-auto`} value={person ?? ''} onChange={(e) => setPerson(e.target.value || null)} aria-label="Filter orang">
            <option value="">Semua orang</option>
            {meta.data?.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </header>

      {tl.isError && <p className="text-sm text-bad">{(tl.error as Error).message}</p>}
      {tl.data && days.length === 0 && (
        <div className="card p-10 text-center text-sm text-muted">Tidak ada catatan di periode ini.</div>
      )}
      {days.length > 0 && (
        <div className="card p-5">
          <ol className="space-y-6">
            {days.map((d) => <DayBlock key={d.date} day={d} openPrs={days.length <= 3} />)}
          </ol>
        </div>
      )}
    </div>
  )
}
