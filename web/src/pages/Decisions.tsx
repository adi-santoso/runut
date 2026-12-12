import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { useDeleteDecision } from '@/api/hooks'
import { useCapture } from '@/components/capture'
import { decisionStatusLabel } from '@/components/DecisionForm'
import { Button, inputBase } from '@/components/ui'
import { RecordLink } from '@/components/RecordLink'
import { formatDate } from '@/lib'

export function Decisions() {
  const { openDecision } = useCapture()
  const del = useDeleteDecision()
  const [q, setQ] = useState('')
  const list = useQuery({
    queryKey: ['decisions', q],
    queryFn: () => unwrap(api.GET('/decisions', { params: { query: { q: q || undefined, per_page: 200 } } })),
    placeholderData: (prev) => prev,
  })
  const items = list.data?.items ?? []
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Keputusan Teknis</h1>
          <p className="text-sm text-muted">Untuk menjawab “kenapa dulu diputuskan begitu?”</p>
        </div>
        <div className="flex gap-2">
          <input className={`${inputBase} w-56`} placeholder="Cari…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="primary" onClick={() => openDecision()}>
            <Plus className="h-4 w-4" /> Catat keputusan
          </Button>
        </div>
      </header>
      {!items.length && (
        <div className="card p-10 text-center text-sm text-muted">
          {q ? 'Tidak ada yang cocok.' : 'Belum ada keputusan teknis. Catat yang pertama — konteks, opsi, dan alasannya.'}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((d) => (
          <article key={d.id} className="card group p-5">
            <div className="flex items-center gap-2 text-xs text-faint">
              <span>{formatDate(d.date)}</span>
              {d.project_name && <span>· {d.project_name}</span>}
              <span className={`ml-auto rounded-full px-2 py-0.5 ${d.status === 'accepted' ? 'bg-ok/10 text-ok' : d.status === 'proposed' ? 'bg-warn/10 text-warn' : 'bg-sunken text-muted'}`}>
                {decisionStatusLabel[d.status]}
              </span>
            </div>
            <h2 className="mt-2 font-semibold leading-snug">{d.title}</h2>
            <dl className="mt-3 space-y-1.5 text-sm">
              {([['Konteks', d.context], ['Opsi', d.options], ['Keputusan', d.decision], ['Alasan', d.rationale], ['Dampak', d.consequences]] as const)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex gap-3">
                    <dt className="w-20 shrink-0 text-faint">{k}</dt>
                    <dd className="whitespace-pre-line text-muted">{v}</dd>
                  </div>
                ))}
            </dl>
            <div className="mt-3 flex items-center gap-3 text-xs text-muted">
              {d.people.length > 0 && <span>{d.people.map((p) => p.name).join(', ')}</span>}
              {d.links.map((l) => (
                <RecordLink key={l.url} href={l.url} className="text-accent hover:underline">{l.label || 'link'}</RecordLink>
              ))}
              <span className="ml-auto flex gap-1 opacity-0 transition group-hover:opacity-100">
                <button onClick={() => openDecision(d)} className="rounded-md p-1.5 text-faint hover:bg-sunken hover:text-ink" aria-label="Ubah"><Pencil className="h-3.5 w-3.5" /></button>
                <button onClick={() => confirm(`Hapus "${d.title}"? Bisa dipulihkan 30 hari.`) && del.mutate(d.id)} className="rounded-md p-1.5 text-faint hover:bg-sunken hover:text-bad" aria-label="Hapus"><Trash2 className="h-3.5 w-3.5" /></button>
              </span>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
