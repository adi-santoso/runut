import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { BlockNoteView } from '@blocknote/mantine'
import { useCreateBlockNote } from '@blocknote/react'
import { ArrowDown, ArrowUp, Clock3, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui'
import { useNoteVersion, useNoteVersions, type Note, type NoteVersion, type NoteVersionSummary } from './hooks'
import { noteMentionSchema } from './NoteMention'
import './noteHistory.css'
import './noteEditor.css'
import './noteCover.css'

const jakartaDateKey = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
function dayLabel(value: string) {
  const date = new Date(value), today = new Date()
  const yesterday = new Date(today.getTime() - 86_400_000)
  if (jakartaDateKey(date) === jakartaDateKey(today)) return 'Hari ini'
  if (jakartaDateKey(date) === jakartaDateKey(yesterday)) return 'Kemarin'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(date)
}
const timeLabel = (value: string) => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(value))
const sizeLabel = (bytes: number) => bytes < 1024 ? `≈${bytes} B` : `≈${(bytes / 1024).toFixed(1)} KB`
const sourceLabel = (source: string) => source === 'claude' ? 'Claude' : source === 'api' ? 'API' : 'kamu'
const reasonLabel = (reason: string, source: string) => ({ auto: 'perubahan otomatis', sebelum_api: `sebelum ditambah ${sourceLabel(source)}`, sebelum_pulih: 'sebelum dipulihkan', sebelum_timpa: 'sebelum ditimpa' }[reason] ?? reason)

type DiffLine = { text: string; kind: 'same' | 'add' | 'remove' }
function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split('\n').slice(0, 2000), b = after.split('\n').slice(0, 2000)
  if (a.length * b.length > 90_000) {
    let start = 0, endA = a.length, endB = b.length
    while (start < endA && start < endB && a[start] === b[start]) start++
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
    return [...a.slice(0, start).map((text) => ({ text, kind: 'same' as const })), ...a.slice(start, endA).map((text) => ({ text, kind: 'remove' as const })), ...b.slice(start, endB).map((text) => ({ text, kind: 'add' as const })), ...a.slice(endA).map((text) => ({ text, kind: 'same' as const }))]
  }
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
  const lines: DiffLine[] = []; let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) lines.push({ text: a[i++], kind: 'same' }), j++
    else if (i < a.length && (j === b.length || table[i + 1][j] >= table[i][j + 1])) lines.push({ text: a[i++], kind: 'remove' })
    else lines.push({ text: b[j++], kind: 'add' })
  }
  return lines
}

function ReadOnlyPreview({ version }: { version: NoteVersion }) {
  const editor = useCreateBlockNote({ schema: noteMentionSchema, initialContent: version.content?.length ? version.content as never : undefined })
  const parsed = useRef(false)
  useEffect(() => {
    if (parsed.current) return
    parsed.current = true
    const hasContent = Boolean(version.content?.length)
    const markdown = hasContent ? version.md_appendix : version.content_md
    if (!markdown.trim()) return
    let blocks
    try {
      blocks = editor.tryParseMarkdownToBlocks(markdown)
    } catch {
      blocks = [{ type: 'paragraph' as const, content: markdown }]
    }
    if (!blocks.length) return
    const last = editor.document.at(-1)
    if (hasContent && last) editor.insertBlocks(blocks, last, 'after')
    else editor.replaceBlocks(editor.document, blocks)
  }, [editor, version])
  const cover = version.cover
  return <>
    {cover && <div className="note-cover mb-3 h-16 overflow-hidden rounded-md" data-gradient={cover.value} aria-hidden="true">
      {cover.id && <img src={'/api/v1/uploads/' + cover.id + '/cover'} alt="" className="h-full w-full object-cover"
        style={{ objectPosition: '50% ' + (cover.y ?? 50) + '%' }} />}
    </div>}
    <BlockNoteView editor={editor} editable={false} slashMenu={false} sideMenu={false} formattingToolbar={false}
      className="note-editor-theme note-history-preview" />
  </>
}

export function NoteHistory({ id, current, onClose, onRestore, restoring }: {
  id: number; current: Note; onClose: () => void; onRestore: (version: NoteVersionSummary) => void; restoring: boolean
}) {
  const list = useNoteVersions(id, true)
  const [selected, setSelected] = useState<number | null>(null)
  const [highlight, setHighlight] = useState(true)
  const items = list.data ?? []
  const detail = useNoteVersion(id, selected)
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => { if (selected === null && items.length) setSelected(items[0].id) }, [items, selected])
  const selectedIndex = items.findIndex((item) => item.id === selected)
  const chosen = items[selectedIndex]
  const lines = useMemo(() => highlight && detail.data ? lineDiff(detail.data.content_md, current.content_md) : [], [highlight, detail.data, current.content_md])
  const truncated = highlight && detail.data && [detail.data.content_md, current.content_md].some((markdown) => markdown.split('\n', 2001).length > 2000)
  useEffect(() => { panelRef.current?.focus() }, [])
  function onPanelKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      if (document.querySelector('dialog[open]')) return
      event.preventDefault(); onClose()
    }
    if (event.key === 'ArrowUp' && selectedIndex > 0) { event.preventDefault(); setSelected(items[selectedIndex - 1].id) }
    if (event.key === 'ArrowDown' && selectedIndex >= 0 && selectedIndex < items.length - 1) { event.preventDefault(); setSelected(items[selectedIndex + 1].id) }
  }
  let previousDay = ''
  return <aside ref={panelRef} tabIndex={-1} onKeyDown={onPanelKeyDown} className="note-history-panel" aria-label="Riwayat versi">
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Clock3 className="size-4 text-muted" />Riwayat versi</h2>
      <Button variant="ghost" className="p-2" aria-label="Tutup riwayat versi" onClick={onClose}><X className="size-4" /></Button>
    </header>
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(9rem,34%)_minmax(0,1fr)]">
      <nav className="min-h-0 overflow-y-auto border-r border-line p-2" aria-label="Daftar versi" aria-busy={list.isPending}>
        {list.isError && <p className="p-2 text-xs text-bad">Riwayat gagal dimuat. Tutup lalu buka kembali.</p>}
        {!list.isPending && !items.length && <p className="p-2 text-xs text-muted">Belum ada versi tersimpan.</p>}
        {items.map((item) => {
          const day = dayLabel(item.created_at), newDay = day !== previousDay; previousDay = day
          return <div key={item.id}>{newDay && <h3 className="px-2 pb-1 pt-3 text-[11px] font-semibold text-faint">{day}</h3>}
            <button type="button" onClick={() => setSelected(item.id)} aria-pressed={selected === item.id}
              className="w-full rounded-lg px-2 py-2 text-left hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent aria-pressed:bg-accent/10">
              <span className="block text-xs font-medium">{timeLabel(item.created_at)} · {sourceLabel(item.source)}</span>
              <span className="mt-0.5 block truncate text-[11px] text-muted">{reasonLabel(item.reason, item.source)} · {sizeLabel(item.size_bytes)}</span>
              <span className="block truncate text-[11px] text-faint">{item.title || 'Tanpa judul'}</span>
            </button>
          </div>
        })}
      </nav>
      <section className="min-w-0 overflow-y-auto p-3" aria-live="polite">
        {detail.isPending && <div className="space-y-2 p-2" aria-busy="true"><div className="h-4 w-2/3 animate-pulse rounded bg-sunken" /><div className="h-4 w-full animate-pulse rounded bg-sunken" /></div>}
        {detail.isError && <Button onClick={() => void detail.refetch()}>Muat ulang pratinjau</Button>}
        {detail.data && chosen && <div key={chosen.id} className="animate-fade">
          <div className="mb-3 flex items-center justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-sm font-semibold">{chosen.title || 'Tanpa judul'}</h3><p className="text-[11px] text-muted">{dayLabel(chosen.created_at)} · {timeLabel(chosen.created_at)}</p></div>
            <div className="flex shrink-0"><Button variant="ghost" className="p-1.5" disabled={selectedIndex <= 0} aria-label="Versi lebih baru" onClick={() => setSelected(items[selectedIndex - 1]?.id)}><ArrowUp className="size-4" /></Button><Button variant="ghost" className="p-1.5" disabled={selectedIndex < 0 || selectedIndex >= items.length - 1} aria-label="Versi lebih lama" onClick={() => setSelected(items[selectedIndex + 1]?.id)}><ArrowDown className="size-4" /></Button></div>
          </div>
          <label className="mb-2 flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} />Sorot perubahan</label>
          <ReadOnlyPreview version={detail.data} />
          {truncated && <p className="mt-2 text-xs text-muted">Perbandingan menampilkan 2.000 baris pertama.</p>}
          {highlight && <div className="mt-3 overflow-hidden rounded-lg border border-line font-mono text-[11px] leading-5">{lines.map((line, i) => <div key={i} className={'note-diff-line note-diff-' + line.kind}><span>{line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : ' '}</span><code>{line.text || ' '}</code></div>)}</div>}
          <div className="mt-3 flex flex-wrap gap-2"><Button variant="primary" disabled={restoring} onClick={() => onRestore(chosen)}><RotateCcw className="size-4" />Pulihkan versi ini</Button></div>
        </div>}
      </section>
    </div>
  </aside>
}
