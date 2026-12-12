import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { FileText } from 'lucide-react'
import { api, unwrap, type Schemas } from '@/api/client'

function NoteLinks({ entries, label, onOpen }: {
  entries: Schemas['NoteSummary'][]
  label: string
  onOpen?: () => void
}) {
  if (!entries.length) return null
  return (
    <section className="animate-enter border-t border-line pt-3.5" aria-label={label}>
      <h2 className="mb-1.5 text-xs font-semibold text-muted">{label}</h2>
      <ul className="space-y-0.5">
        {entries.map((note) => (
          <li key={note.id}>
            <Link to={'/catatan/' + note.id} onClick={onOpen}
              className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-sunken hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">
              {note.icon ? <span aria-hidden>{note.icon}</span> : <FileText className="size-4 shrink-0 text-faint" />}
              <span className="truncate">{note.title || 'Tanpa judul'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function RelatedNotes({ kind, id, onOpen, initial }: {
  kind: 'pull_request' | 'activity' | 'decision' | 'note'
  id: number
  onOpen?: () => void
  initial?: Schemas['NoteSummary'][]
}) {
  const links = useQuery({
    queryKey: ['note-backlinks', kind, id],
    initialData: initial,
    queryFn: ({ signal }) => unwrap(api.GET('/notes/backlinks', { params: { query: { kind, id } }, signal })),
  })
  return <NoteLinks entries={links.data ?? []} label={kind === 'note' ? 'Disebut di' : 'Catatan terkait'} onOpen={onOpen} />
}
