import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, FileText, GitPullRequest, Lightbulb, Search } from 'lucide-react'
import { api, unwrap, type SearchResult } from '@/api/client'
import { formatDate } from '@/lib'

const icon = {
  activity: <CheckCircle2 className="h-4 w-4 text-accent2" />,
  pull_request: <GitPullRequest className="h-4 w-4 text-accent" />,
  decision: <Lightbulb className="h-4 w-4 text-warn" />,
  note: <FileText className="h-4 w-4 text-muted" />,
}
const kindLabel = { activity: 'Kegiatan', pull_request: 'PR', decision: 'Keputusan', note: 'Catatan' }

/** Pencarian global di dalam palet ⌘K: panah atas/bawah + Enter untuk membuka. */
export function SearchPanel({ onOpen }: { onOpen: (r: SearchResult) => void }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 180)
    return () => clearTimeout(t)
  }, [text])
  const res = useQuery({
    queryKey: ['search', q],
    enabled: q !== '',
    queryFn: () => unwrap(api.GET('/search', { params: { query: { q, limit: 40 } } })),
    placeholderData: (prev) => prev,
  })
  const items = q ? res.data ?? [] : []
  useEffect(() => setSel(0), [q])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((s) => Math.min(s + 1, items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((s) => Math.max(s - 1, 0))
    } else if (e.key === 'Enter' && items[sel]) {
      e.preventDefault()
      onOpen(items[sel])
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 rounded-xl border border-line bg-sunken px-4 focus-within:border-accent">
        <Search className="h-4 w-4 shrink-0 text-faint" />
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder="Cari kegiatan, PR, keputusan… mis. “refund wawawa”, “#85”, “OOM”"
          className="w-full bg-transparent py-3 text-base text-ink placeholder:text-faint focus:outline-none"
          aria-label="Kata kunci"
        />
      </div>
      <ul ref={listRef} className="mt-3 max-h-[50vh] overflow-y-auto" role="listbox" aria-label="Hasil pencarian">
        {q && !res.isFetching && items.length === 0 && <li className="py-8 text-center text-sm text-faint">Tidak ada yang cocok.</li>}
        {!q && <li className="py-8 text-center text-sm text-faint">Semua kata harus cocok. Mencari di judul, catatan, project, repo, nomor PR, dan author.</li>}
        {items.map((r, i) => (
          <li key={`${r.kind}-${r.id}`} data-i={i} role="option" aria-selected={i === sel}>
            <button
              onClick={() => onOpen(r)}
              onMouseMove={() => setSel(i)}
              className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${i === sel ? 'bg-accent/10' : ''}`}
            >
              <span className="mt-0.5">{icon[r.kind]}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.title}</span>
                <span className="block truncate text-xs text-muted">{kindLabel[r.kind]} · {r.subtitle}</span>
              </span>
              <span className="shrink-0 text-xs text-faint">{formatDate(r.date)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
