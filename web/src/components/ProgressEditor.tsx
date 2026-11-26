import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { api, unwrap, type Activity } from '@/api/client'
import { useApiMutation } from '@/api/hooks'
import { formatDay, spanText, todayISO } from '@/lib'
import { ErrorText, inputBase } from './ui'

/** Catatan progres harian untuk kegiatan/todo yang berjalan beberapa hari (disimpan langsung, terpisah dari tombol Simpan). */
export function ProgressEditor({ activity, onUpdated }: { activity: Activity; onUpdated?: (a: Activity) => void }) {
  const [cur, setCur] = useState(activity)
  const [note, setNote] = useState('')
  const [day, setDay] = useState(todayISO())
  useEffect(() => setCur(activity), [activity])
  const done = (a: Activity) => {
    setCur(a)
    onUpdated?.(a)
  }
  const add = useApiMutation((v: { note: string; date: string }) =>
    unwrap(api.POST('/activities/{id}/progress', { params: { path: { id: cur.id } }, body: { ...v, source: 'web' } })),
  )
  const del = useApiMutation((progressId: number) =>
    unwrap(api.DELETE('/activities/{id}/progress/{progressId}', { params: { path: { id: cur.id, progressId } } })),
  )
  const submit = () => {
    if (!note.trim()) return
    add.mutate({ note: note.trim(), date: day }, { onSuccess: (a) => { done(a); setNote('') } })
  }
  const span = spanText(cur)

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-medium text-muted">Progres harian</span>
        {span && <span className="text-xs text-accent2">{span}</span>}
      </div>
      {cur.progress.length > 0 && (
        <ul className="mb-2 space-y-1 border-l-2 border-accent2/40 pl-3 text-sm">
          {cur.progress.map((p) => (
            <li key={p.id} className="group flex items-start gap-2">
              <span className="w-24 shrink-0 text-xs leading-5 text-faint">{formatDay(p.date)}</span>
              <span className="min-w-0 flex-1">{p.note}</span>
              <button type="button" onClick={() => del.mutate(p.id, { onSuccess: done })} aria-label="Hapus progres"
                className="px-1 text-faint opacity-0 transition hover:text-bad group-hover:opacity-100 focus:opacity-100">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input type="date" aria-label="Tanggal progres" className={`${inputBase} w-36 shrink-0`} min={cur.date} value={day} onChange={(e) => setDay(e.target.value)} />
        <input
          className={`${inputBase} min-w-0 flex-1`}
          placeholder="Apa yang dikerjakan hari itu…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault() // jangan submit form kegiatan
              submit()
            }
          }}
        />
        <button type="button" onClick={submit} disabled={add.isPending || !note.trim()}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line px-3 text-sm font-medium hover:bg-sunken disabled:opacity-50">
          <Plus className="h-4 w-4" /> Tambah
        </button>
      </div>
      <ErrorText error={add.error ?? del.error} />
    </div>
  )
}
