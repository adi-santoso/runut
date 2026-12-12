import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, FileText, GitPullRequest, Lightbulb, Plus, Search } from 'lucide-react'
import { api, unwrap, type SearchResult } from '@/api/client'
import { notePath, noteTitle, useCreateNote, useNoteTree } from '@/catatan/hooks'
import { ago, formatDate } from '@/lib'
import { ErrorText } from './ui'

const icons = {
  activity: <CheckCircle2 className="size-4 text-accent2" />,
  pull_request: <GitPullRequest className="size-4 text-accent" />,
  decision: <Lightbulb className="size-4 text-warn" />,
  note: <FileText className="size-4 text-muted" />,
}
const kindLabel = { activity: 'Kegiatan', pull_request: 'PR', decision: 'Keputusan', note: 'Catatan' }

export type SearchSelection = Pick<SearchResult, 'kind' | 'id'> & { focusTitle?: boolean }

type Entry = SearchSelection & { title: string; subtitle: string; when: string; icon?: string | null }

export function SearchPanel({ onOpen }: { onOpen: (item: SearchSelection) => void }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState(0)
  const listId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const keyword = text.trim()
  const searching = keyword !== ''
  const settled = keyword === q
  const notes = useNoteTree()
  const recent = useQuery({
    queryKey: ['notes', 'recently-opened'],
    enabled: !searching,
    queryFn: () => unwrap(api.GET('/notes/recently-opened')),
  })
  const create = useCreateNote()

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(keyword), 180)
    return () => window.clearTimeout(timer)
  }, [keyword])

  const search = useQuery({
    queryKey: ['search', q],
    enabled: searching && settled,
    queryFn: ({ signal }) => unwrap(api.GET('/search', { params: { query: { q, limit: 40 } }, signal })),
  })
  const byId = useMemo(() => new Map(notes.data?.map((note) => [note.id, note])), [notes.data])
  let items: Entry[] = []
  if (searching) {
    if (settled && search.data) {
      items = search.data.map((item) => ({
        ...item,
        when: formatDate(item.date),
        icon: item.kind === 'note' ? byId.get(item.id)?.icon : undefined,
      }))
    }
  } else if (recent.data) {
    items = recent.data
      .map((note) => ({
        id: note.id,
        kind: 'note',
        title: noteTitle(note),
        subtitle: notePath(note, byId),
        when: ago(note.updated_at),
        icon: note.icon,
      }))
  }

  const loading = searching ? (!settled || search.isPending) : recent.isPending
  const offerCreate = searching && settled && search.isSuccess && items.length === 0
  const count = items.length + Number(offerCreate)
  const active = count ? Math.min(selected, count - 1) : -1
  const optionId = (index: number) => `${listId}-${index}`

  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function submitNew() {
    if (offerCreate && !create.isPending) {
      create.mutate({ title: keyword, source: 'web' }, {
        onSuccess: (note) => onOpen({ id: note.id, kind: 'note', focusTitle: true }),
      })
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || count === 0) return
    switch (event.key) {
      case 'ArrowDown':
        setSelected(Math.min(active + 1, count - 1))
        break
      case 'ArrowUp':
        setSelected(Math.max(active - 1, 0))
        break
      case 'Enter':
        if (items[active]) onOpen(items[active])
        else submitNew()
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <div>
      <div className="flex items-center gap-3 rounded-xl border border-line bg-sunken px-4 focus-within:border-accent">
        <Search className="size-4 shrink-0 text-faint" aria-hidden />
        <input
          autoFocus
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setSelected(0)
            create.reset()
          }}
          onKeyDown={onKeyDown}
          placeholder="Cari kegiatan, PR, keputusan, dan catatan…"
          className="w-full bg-transparent py-3 text-base text-ink placeholder:text-faint focus:outline-none"
          role="combobox"
          aria-label="Kata kunci"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={count > 0}
          aria-activedescendant={active < 0 ? undefined : optionId(active)}
        />
      </div>

      {!searching && items.length > 0 && <p className="px-3 pt-3 text-xs font-medium text-muted">Terakhir dibuka</p>}
      <ul ref={listRef} id={listId} className="mt-2 max-h-[50vh] overflow-y-auto" role="listbox"
        aria-label={searching ? 'Hasil pencarian' : 'Terakhir dibuka'} aria-busy={loading || create.isPending}>
        {items.map((item, index) => (
          <li key={`${item.kind}-${item.id}`} id={optionId(index)} role="option" aria-selected={index === active}
            onMouseMove={() => setSelected(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => onOpen(item)}
            className={`flex w-full cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${index === active ? 'bg-accent/10' : ''}`}>
            <span className="mt-0.5 grid size-4 shrink-0 place-items-center" aria-hidden>{item.icon || icons[item.kind]}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{item.title}</span>
              <span className="block truncate text-xs text-muted">
                {kindLabel[item.kind]}{item.subtitle && !(item.kind === 'note' && item.subtitle === 'Catatan') ? ` · ${item.subtitle}` : ''}
              </span>
            </span>
            <span className="shrink-0 text-xs text-faint">{item.when}</span>
          </li>
        ))}
        {offerCreate && (
          <li id={optionId(0)} role="option" aria-selected aria-disabled={create.isPending}
            onMouseDown={(event) => event.preventDefault()} onClick={submitNew}
            className="flex cursor-pointer items-center gap-3 rounded-lg bg-accent/10 px-3 py-2.5 text-sm font-medium text-accent">
            <Plus className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{create.isPending ? 'Membuat catatan…' : `Buat catatan “${keyword}”`}</span>
          </li>
        )}
      </ul>

      {loading && <p className="px-3 py-5 text-sm text-faint" role="status">{searching ? 'Mencari…' : 'Memuat catatan…'}</p>}
      {!searching && !loading && !recent.isError && items.length === 0 &&
        <p className="px-3 py-5 text-sm text-faint">Masukkan kata kunci untuk mencari.</p>}
      <ErrorText error={create.error || (searching ? settled && search.error : recent.error)} />
    </div>
  )
}
