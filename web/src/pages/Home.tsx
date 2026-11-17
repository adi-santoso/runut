import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { formatDate, formatRange } from '@/lib'
import { ActivityList } from '@/components/ActivityList'

/** Halaman awal tahap M1: memastikan data hasil impor terbaca lewat API. Diganti dashboard penuh di M3. */
export function Home() {
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => unwrap(api.GET('/meta')) })
  const sprints = useQuery({ queryKey: ['sprints'], queryFn: () => unwrap(api.GET('/sprints')) })
  const cur = meta.data?.current_sprint
  const prs = useQuery({
    queryKey: ['prs', 'sprint', cur?.number],
    enabled: !!cur,
    queryFn: () => unwrap(api.GET('/pull-requests', { params: { query: { period: 'sprint:current', per_page: 500 } } })),
  })

  const recent = useQuery({
    queryKey: ['activities', 'recent'],
    queryFn: () => unwrap(api.GET('/activities', { params: { query: { per_page: 15 } } })),
  })

  if (meta.isError) return <ErrorBox message={(meta.error as Error).message} />
  if (!meta.data) return <p className="text-sm text-muted">Memuat…</p>
  const { counts } = meta.data

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{cur?.name ?? 'Belum ada sprint'}</h1>
          {cur && <p className="text-sm text-muted">{formatRange(cur.start_date, cur.end_date)}</p>}
        </div>
        <a href="/api/docs" className="flex items-center gap-1.5 text-sm font-medium text-accent">
          Dokumentasi API <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Kegiatan tercatat" value={counts.activities} />
        <Stat label="PR direview" value={counts.pull_requests} />
        <Stat label="PR sprint ini" value={prs.data?.items.length ?? '–'} />
        <Stat label="Rentang data" value={`${formatDate(counts.first_date)} – ${formatDate(counts.last_date)}`} small />
      </section>

      <section className="card px-5 pb-2 pt-5">
        <h2 className="font-semibold">Kegiatan terbaru</h2>
        <ActivityList items={recent.data?.items ?? []} empty="Belum ada kegiatan. Tekan ⌘K untuk mencatat." />
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="card p-5">
          <h2 className="font-semibold">Sprint</h2>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-faint">
              <tr>
                <th className="pb-2 font-medium">Sprint</th>
                <th className="pb-2 font-medium">Tanggal</th>
                <th className="pb-2 font-medium">Statistik s/d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sprints.data?.map((s) => (
                <tr key={s.id}>
                  <td className="py-2">
                    {s.name}
                    {s.is_current && <span className="ml-2 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">berjalan</span>}
                  </td>
                  <td className="py-2 text-muted">{formatRange(s.start_date, s.end_date)}</td>
                  <td className="py-2 text-muted">{formatDate(s.effective_end)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card p-5">
          <h2 className="font-semibold">Project &amp; repo GitHub</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {meta.data.projects.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>{p.name}</span>
                <span className="text-xs text-faint">{p.repos.map((r) => r.pattern.replace('konnco/', '')).join(', ') || '—'}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  )
}

function Stat({ label, value, small }: { label: string; value: number | string; small?: boolean }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={`mt-2 font-semibold tabular-nums ${small ? 'text-base' : 'text-3xl'}`}>{value}</div>
    </div>
  )
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="card border-bad/40 p-5 text-sm">
      <div className="font-semibold text-bad">Gagal memuat data</div>
      <div className="mt-1 text-muted">{message}</div>
    </div>
  )
}
