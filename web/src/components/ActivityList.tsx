import { Check, Copy, Pencil, Trash2 } from 'lucide-react'
import type { Activity } from '@/api/client'
import { useActivityAction } from '@/api/hooks'
import { formatDay, formatMinutes, spanText } from '@/lib'
import { RecordLink } from './RecordLink'
import { useCapture } from './capture'
import { statusLabel } from './ui'

/** Daftar kegiatan. `day` (timeline): tampilkan progres hari itu; tanpa `day`: tampilkan progres terakhir. */
export function ActivityList({ items, empty, showDate = true, day }: { items: Activity[]; empty: string; showDate?: boolean; day?: string }) {
  const { openActivity } = useCapture()
  const action = useActivityAction()
  if (!items.length) return <p className="py-6 text-center text-sm text-faint">{empty}</p>
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id} className="group flex items-start gap-3 py-2.5 text-sm">
          {a.status !== 'done' ? (
            <button
              onClick={() => action.mutate({ id: a.id, action: 'complete' })}
              className="mt-0.5 grid h-4.5 w-4.5 shrink-0 place-items-center rounded border border-line text-transparent hover:border-ok hover:text-ok"
              title="Tandai selesai"
              aria-label="Tandai selesai"
            >
              <Check className="h-3 w-3" />
            </button>
          ) : (
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent2" />
          )}
          <div className="min-w-0 flex-1">
            <div className="font-medium">{a.title}</div>
            <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
              {showDate && <span>{formatDay(a.date)}</span>}
              {spanText(a) && <span className="rounded bg-accent2/15 px-1.5 font-medium text-accent2">{spanText(a)}</span>}
              {a.start_time && <span>{a.start_time}–{a.end_time}</span>}
              {a.duration_min != null && <span>{formatMinutes(a.duration_min)}</span>}
              <span>{a.category_name}</span>
              {a.project_name && <span>· {a.project_name}</span>}
              {a.status !== 'done' && <span className="text-warn">· {statusLabel[a.status]}</span>}
              {a.deadline && <span className="text-warn">· deadline {formatDay(a.deadline)}</span>}
              {a.people.length > 0 && <span>· {a.people.map((p) => p.name).join(', ')}</span>}
              {a.links.map((l) => (
                <RecordLink key={l.url} href={l.url} className="text-accent hover:underline">
                  {l.label || 'link'}
                </RecordLink>
              ))}
            </div>
            <ProgressNotes a={a} day={day} />
          </div>
          <div className="flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
            <IconBtn label="Ubah" onClick={() => openActivity({ editing: a })}><Pencil className="h-3.5 w-3.5" /></IconBtn>
            <IconBtn label="Salin ke hari ini" onClick={() => action.mutate({ id: a.id, action: 'duplicate' })}><Copy className="h-3.5 w-3.5" /></IconBtn>
            <IconBtn label="Hapus (ke sampah)" onClick={() => confirm(`Hapus "${a.title}"? Bisa dipulihkan 30 hari.`) && action.mutate({ id: a.id, action: 'delete' })}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        </li>
      ))}
    </ul>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className="rounded-md p-1.5 text-faint hover:bg-sunken hover:text-ink">
      {children}
    </button>
  )
}

function ProgressNotes({ a, day }: { a: Activity; day?: string }) {
  const notes = day ? a.progress.filter((p) => p.date === day) : a.progress.slice(-1)
  if (!notes.length) return null
  return (
    <ul className="mt-1 space-y-0.5 border-l-2 border-accent2/40 pl-2 text-xs text-muted">
      {notes.map((p) => (
        <li key={p.id}>
          {!day && <span className="text-faint">{formatDay(p.date)} · </span>}
          {p.note}
        </li>
      ))}
    </ul>
  )
}
