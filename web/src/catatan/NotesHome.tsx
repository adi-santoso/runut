import { Link } from 'react-router'
import { FileText, NotebookPen, Plus } from 'lucide-react'
import { Button } from '@/components/ui'
import { ago } from '@/lib'
import { noteTitle, type NoteSummary } from './hooks'

function parentTitles(note: NoteSummary, byId: Map<number, NoteSummary>) {
  const titles: string[] = []
  const visited = new Set([note.id])
  let id = note.parent_id
  while (id !== null && !visited.has(id)) {
    const parent = byId.get(id)
    if (!parent) break
    titles.unshift(noteTitle(parent))
    visited.add(id)
    id = parent.parent_id
  }
  return titles.join(' › ')
}

export default function NotesHome({ tree, loading, onCreate }: {
  tree: NoteSummary[]; loading: boolean; onCreate: () => void
}) {
  const latest = [...tree].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 12)
  const byId = new Map(tree.map((item) => [item.id, item]))
  return (
    <section className="mx-auto max-w-4xl space-y-7 px-5 py-10 sm:px-9 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Catatan</h1>
        <Button variant="primary" onClick={onCreate}><Plus className="h-4 w-4" />Catatan baru</Button>
      </div>
      {loading ? (
        <div aria-label="Memuat catatan" aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <div key={i} className="card h-36 bg-sunken" />)}
        </div>
      ) : latest.length ? (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted">Baru diubah</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {latest.map((note) => {
              const path = parentTitles(note, byId)
              return (
                <Link
                  to={'/catatan/' + note.id}
                  key={note.id}
                  className="card group flex min-h-36 min-w-0 flex-col gap-2 p-4 hover:-translate-y-px hover:border-accent/40 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {note.icon ? <span className="shrink-0" aria-hidden>{note.icon}</span> : <FileText className="h-4 w-4 shrink-0 text-faint" />}
                    <h3 className="truncate text-sm font-semibold group-hover:text-accent">{noteTitle(note)}</h3>
                  </div>
                  <p className="min-h-9 line-clamp-2 text-xs leading-relaxed text-muted">{note.snippet}</p>
                  <div className="mt-auto min-w-0 text-xs text-faint">
                    {path && <p className="truncate" title={path}>{path}</p>}
                    <p>Diubah {ago(note.updated_at)}</p>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="card grid min-h-48 place-items-center p-7 text-center">
          <div className="space-y-3">
            <NotebookPen className="mx-auto h-8 w-8 text-accent" />
            <h2 className="font-semibold">Mulai dari catatan pertama</h2>
            <Button variant="secondary" onClick={onCreate}><Plus className="h-4 w-4" />Buat catatan</Button>
          </div>
        </div>
      )}
    </section>
  )
}
