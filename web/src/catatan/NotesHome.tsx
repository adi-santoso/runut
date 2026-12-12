import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { FileText, NotebookPen, Plus, Sparkles } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { Button } from '@/components/ui'
import { ago } from '@/lib'
import { notePath, noteTitle, type NoteSummary } from './hooks'

export default function NotesHome({ tree, projectId, loading, onCreate, onTemplates }: {
  tree: NoteSummary[]; projectId: number | null; loading: boolean; onCreate: () => void; onTemplates: () => void
}) {
  const recentQuery = useQuery({ queryKey: ['notes', 'recently-opened'], queryFn: () => unwrap(api.GET('/notes/recently-opened')) })
  const recent = (recentQuery.data ?? []).filter((note) => projectId === null || note.project_id === projectId).slice(0, 5)
  const latest = tree.filter((note) => projectId === null || note.project_id === projectId).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 12)
  const byId = new Map(tree.map((item) => [item.id, item]))
  return (
    <section className="mx-auto max-w-4xl space-y-7 px-5 py-10 sm:px-9 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Catatan</h1>
        <div className="flex items-center gap-1">
          <Button variant="primary" onClick={onCreate}><Plus className="h-4 w-4" />Catatan baru</Button>
          <Button variant="secondary" onClick={onTemplates} aria-label="Buat dari template" title="Buat dari template"><Sparkles className="h-4 w-4" /></Button>
        </div>
      </div>
      {(recent.length > 0 || recentQuery.isPending) && <div className="space-y-3">
        <h2 className="text-sm font-semibold text-muted">Terakhir dibuka</h2>
        <div className="flex snap-x gap-3 overflow-x-auto pb-2" aria-label="Terakhir dibuka" aria-busy={recentQuery.isPending}>
          {recentQuery.isPending && [1, 2, 3].map((item) => <div key={item} className="card h-24 w-56 shrink-0 animate-pulse bg-sunken" />)}
          {recent.map((note) => <Link to={'/catatan/' + note.id} key={note.id} className="card group flex min-h-24 w-56 shrink-0 snap-start flex-col gap-2 p-3 hover:-translate-y-px hover:border-accent/40 focus-visible:ring-2 focus-visible:ring-accent">
            <div className="flex min-w-0 items-center gap-2">{note.icon ? <span aria-hidden>{note.icon}</span> : <FileText className="size-4 shrink-0 text-faint" />}<h3 className="truncate text-sm font-semibold group-hover:text-accent">{noteTitle(note)}</h3></div>
            <p className="line-clamp-2 text-xs text-muted">{note.snippet}</p>
          </Link>)}
        </div>
      </div>}
      {loading ? (
        <div aria-label="Memuat catatan" aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <div key={i} className="card h-36 bg-sunken" />)}
        </div>
      ) : latest.length ? (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted">Baru diubah</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {latest.map((note) => {
              const path = notePath(note, byId)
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
            <h2 className="font-semibold">{projectId === null ? 'Mulai dari catatan pertama' : 'Belum ada catatan untuk project ini'}</h2>
            <Button variant="secondary" onClick={onCreate}><Plus className="h-4 w-4" />Buat catatan</Button>
          </div>
        </div>
      )}
    </section>
  )
}
