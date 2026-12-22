import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { ChevronRight, SmilePlus, Star } from 'lucide-react'
import { EmojiPicker } from 'frimousse'
import { RelatedNotes } from '@/components/RelatedNotes'
import { Button, Dialog, ErrorText } from '@/components/ui'
import { api, unwrap } from '@/api/client'
import { noteKey, noteTitle, noteTreeKey, restoreNoteVersion, updateTreeNote, useNote, useNoteActions, type Note, type NoteSummary, type NoteVersionSummary } from './hooks'
import { replaceOpenNote, useNoteSave } from './noteSave'
import { NoteMenu } from './NoteMenu'
import { NoteCover } from './NoteCover'
import { NoteProject } from './NoteProject'
import { useNoteTemplates } from './NoteTemplateGallery'
import './noteDetail.css'

const NoteEditor = lazy(() => import('./NoteEditor'))
const NoteHistory = lazy(() => import('./NoteHistory').then((module) => ({ default: module.NoteHistory })))

const recentEmojiKey = 'catatanku:notes:emoji'
const fallbackEmoji = ['📝', '📌', '💡', '📚', '📋', '💻', '🎯', '✅']

function readRecentEmoji(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(recentEmojiKey) ?? '[]')
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 8) : []
  } catch {
    return []
  }
}

function NoteIcon({ value, onChange, disabled = false }: { value: string | null; onChange: (value: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [recent, setRecent] = useState(readRecentEmoji)
  const wrapper = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keydown)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keydown)
    }
  }, [open])

  function choose(emoji: string) {
    if (emoji) {
      const next = [emoji, ...recent.filter((item) => item !== emoji)].slice(0, 8)
      setRecent(next)
      localStorage.setItem(recentEmojiKey, JSON.stringify(next))
    }
    onChange(emoji)
    setOpen(false)
    button.current?.focus()
  }

  return (
    <div ref={wrapper} className="relative w-fit">
      <button
        ref={button}
        type="button"
        className={value ? 'rounded-xl px-2 text-[56px] leading-tight hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent' :
          'inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent'}
        aria-expanded={open}
        aria-label={value ? 'Ganti ikon' : 'Tambah ikon'}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {value || <><SmilePlus className="h-4 w-4" />Tambah ikon</>}
      </button>
      {open && (
        <div className="note-popover card absolute top-full left-0 z-30 mt-2 w-[min(18rem,75vw)] bg-surface p-2">
          <EmojiPicker.Root
            columns={8}
            autoFocus
            locale="id"
            onEmojiSelect={({ emoji }) => choose(emoji)}
            className="flex flex-col gap-2"
          >
            <EmojiPicker.Search className="rounded-lg bg-sunken px-2.5 py-2 text-sm focus:outline-accent" placeholder="Cari emoji…" aria-label="Cari emoji" />
            <div className="flex flex-wrap gap-0.5 px-1" aria-label={recent.length ? 'Emoji terbaru' : 'Emoji umum'}>
              {(recent.length ? recent : fallbackEmoji).map((emoji) => (
                <button className="rounded-md p-1 hover:bg-sunken" key={emoji} type="button" onClick={() => choose(emoji)}>{emoji}</button>
              ))}
            </div>
            <EmojiPicker.Viewport className="relative h-44 outline-none">
              <EmojiPicker.Loading className="px-2 text-sm text-muted">Memuat emoji…</EmojiPicker.Loading>
              <EmojiPicker.Empty className="px-2 text-sm text-muted">Emoji tidak ditemukan.</EmojiPicker.Empty>
              <EmojiPicker.List className="note-emoji-list text-sm" />
            </EmojiPicker.Viewport>
          </EmojiPicker.Root>
          {value && <Button variant="ghost" disabled={disabled} onClick={() => choose('')} className="mt-1 w-full">Hapus ikon</Button>}
        </div>
      )}
    </div>
  )
}

function notePath(note: Note, tree: NoteSummary[]) {
  if (!tree.length) return note.breadcrumbs
  const byId = new Map(tree.map((item) => [item.id, item]))
  const result: NoteSummary[] = []
  const seen = new Set([note.id])
  let id = (byId.get(note.id) ?? note).parent_id
  while (id !== null && !seen.has(id)) {
    const parent = byId.get(id)
    if (!parent) break
    result.unshift(parent)
    seen.add(id)
    id = parent.parent_id
  }
  return result
}

function Breadcrumbs({ note, title, tree }: { note: Note; title: string; tree: NoteSummary[] }) {
  const parents = notePath(note, tree)
  return (
    <nav aria-label="Jalur catatan" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted">
      <Link to="/catatan" className="shrink-0 rounded hover:text-accent">Catatan</Link>
      {parents.length > 2 && (
        <>
          <ChevronRight className="h-3 w-3 shrink-0 text-faint" />
          <details className="relative shrink-0">
            <summary className="cursor-pointer list-none rounded px-1 hover:bg-sunken" aria-label="Lihat semua induk">…</summary>
            <div className="note-popover card absolute top-full left-0 z-30 mt-2 flex w-48 flex-col bg-surface p-1">
              {parents.slice(0, -2).map((parent) => (
                <Link className="truncate rounded px-2 py-1.5 hover:bg-sunken" key={parent.id} to={'/catatan/' + parent.id}>{noteTitle(parent)}</Link>
              ))}
            </div>
          </details>
        </>
      )}
      {parents.slice(-2).map((parent) => (
        <span className="flex min-w-0 items-center gap-1.5" key={parent.id}>
          <ChevronRight className="h-3 w-3 shrink-0 text-faint" />
          <Link className="max-w-28 truncate rounded hover:text-accent" to={'/catatan/' + parent.id} title={noteTitle(parent)}>{noteTitle(parent)}</Link>
        </span>
      ))}
      <ChevronRight className="h-3 w-3 shrink-0 text-faint" />
      <span aria-current="page" className="truncate text-ink">{noteTitle({ title })}</span>
    </nav>
  )
}

const widthKey = (id: number) => 'runut.notes.width.' + id

function isFullWidth(id: number) {
  try {
    return localStorage.getItem(widthKey(id)) !== 'reading'
  } catch {
    return true
  }
}

function LoadedNote({ note, tree, autoFocus, onDelete, onMessage }: {
  note: Note; tree: NoteSummary[]; autoFocus: boolean; onDelete: () => void; onMessage: (message: string, undo?: () => void) => void
}) {
  const save = useNoteSave(note)
  const client = useQueryClient()
  const { patch, create } = useNoteActions()
  const templates = useNoteTemplates()
  const navigate = useNavigate()
  const [resolutionError, setResolutionError] = useState<unknown>(null)
  const [resolving, setResolving] = useState(false)
  const [hasContent, setHasContent] = useState(() => Boolean(note.content_md.trim() || note.md_appendix.trim()))
  const [historyOpen, setHistoryOpen] = useState(false)
  const [fullWidth, setFullWidth] = useState(() => isFullWidth(note.id))
  const [restoreTarget, setRestoreTarget] = useState<NoteVersionSummary | null>(null)
  const [restoring, setRestoring] = useState(false)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const editorRef = useRef<{ focus: () => void } | null>(null)
  const returnToTitle = useCallback(() => titleRef.current?.focus(), [])
  const empty = !save.title.trim() && !hasContent
  const editorChanged = useCallback((serialize: () => import('./noteSave').NoteChanges) => save.change(serialize), [save])
  async function startFromTemplate(templateId: number) {
    if (!empty) return
    try {
      const created = await create.mutateAsync({ template_id: templateId, parent_id: note.parent_id ?? undefined, source: 'web' })
      navigate(`/catatan/${created.id}`, { replace: true, state: { focusNoteTitle: true } })
    } catch (error) { onMessage(error instanceof Error ? error.message : 'Gagal membuat catatan dari template.') }
  }
  useEffect(() => {
    if (note.is_template) return
    let active = true
    const timer = window.setTimeout(() => {
      void unwrap(api.POST('/notes/{id}/opened', { params: { path: { id: note.id } } })).then((summary) => {
        if (!active) return
        const cached = client.getQueryData<NoteSummary[]>(noteTreeKey)?.find(({ id }) => id === note.id)
        const opened_at = summary.opened_at
        updateTreeNote(client, note.id, { opened_at })
        client.setQueryData<Note>(noteKey(note.id), (item) => item && { ...item, opened_at })
        client.setQueryData<NoteSummary[]>(['notes', 'recently-opened'], (items) => {
          if (!items) return items
          const current = items.filter(({ id }) => id !== note.id)
          return [{ ...summary, ...cached, opened_at }, ...current].slice(0, 5)
        })
      }).catch(() => undefined)
    }, 350)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [client, note.id, note.is_template])
  useEffect(() => {
    if (!autoFocus) return
    const dialog = document.querySelector('dialog[open]')
    if (!dialog) {
      titleRef.current?.focus()
      return
    }
    // Dialog pencarian masih terbuka selama animasi penutupan.
    const observer = new MutationObserver(() => {
      if (!dialog.hasAttribute('open')) {
        observer.disconnect()
        titleRef.current?.focus()
      }
    })
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
    return () => observer.disconnect()
  }, [autoFocus])
  useLayoutEffect(() => {
    const textarea = titleRef.current
    if (!textarea) return
    const adjust = () => {
      textarea.style.height = '0'
      textarea.style.height = textarea.scrollHeight + 'px'
    }
    adjust()
    let width = textarea.clientWidth
    let frame = 0
    const observer = new ResizeObserver(() => {
      if (width === textarea.clientWidth) return
      width = textarea.clientWidth
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(adjust)
    })
    observer.observe(textarea)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [save.title])

  function toggleWidth() {
    setFullWidth(!fullWidth)
    try {
      if (fullWidth) localStorage.setItem(widthKey(note.id), 'reading')
      else localStorage.removeItem(widthKey(note.id))
    } catch { /* Preferensi lebar hanya berlaku selama halaman terbuka. */ }
  }

  async function resolve(overwrite: boolean) {
    setResolving(true)
    setResolutionError(null)
    try {
      await save.resolve(overwrite)
    } catch (error) {
      setResolutionError(error)
    } finally {
      setResolving(false)
    }
  }

  async function restoreVersion(targetId: number) {
    setRestoring(true)
    try {
      const expectedVersion = await save.prepareRestore()
      const restored = await restoreNoteVersion(note.id, targetId, expectedVersion)
      replaceOpenNote(client, restored.note)
      setHasContent(Boolean(restored.note.content_md.trim()))
      setRestoreTarget(null)
      onMessage('Dipulihkan', restored.undoVersionId ? () => {
        void undoVersionNow(restored.undoVersionId, restored.note.version).then(() => onMessage('Pemulihan dibatalkan')).catch((error: unknown) => onMessage(error instanceof Error ? error.message : 'Gagal membatalkan pemulihan'))
      } : undefined)
      await Promise.all([client.invalidateQueries({ queryKey: ['notes', note.id, 'versions'] }), client.invalidateQueries({ queryKey: ['notes', 'tree'] })])
    } catch (error) {
      setResolutionError(error)
      onMessage(error instanceof Error ? error.message : 'Gagal memulihkan versi')
    } finally { setRestoring(false) }
  }

  async function undoVersionNow(versionId: number, expectedVersion: number) {
    const currentVersion = await save.prepareRestore()
    if (currentVersion !== expectedVersion) throw new Error('Catatan berubah setelah pemulihan. Batalkan versi ini tidak dilakukan agar perubahan baru tetap aman.')
    const restored = await restoreNoteVersion(note.id, versionId, expectedVersion)
    replaceOpenNote(client, restored.note)
    setHasContent(Boolean(restored.note.content_md.trim()))
    await Promise.all([client.invalidateQueries({ queryKey: ['notes', note.id, 'versions'] }), client.invalidateQueries({ queryKey: ['notes', 'tree'] })])
  }

  return (
    <div data-note-page={note.id} className={'note-detail-layout' + (historyOpen ? ' is-history-open' : '')}>
    <div className="note-detail-main">
      <header className="note-sticky sticky top-0 z-10 flex min-h-12 items-center gap-3 border-b border-line px-3 sm:px-5">
        <Breadcrumbs note={note} title={save.title} tree={tree} />
        <div aria-live="polite" className="shrink-0 text-right text-xs text-muted">
          {save.phase === 'saving' && 'Menyimpan…'}
          {save.phase === 'saved' && <span className="note-saved text-ok">Tersimpan</span>}
          {save.phase === 'failed' && <button type="button" className="text-bad underline" onClick={() => void save.flush()}>Gagal menyimpan · Coba lagi</button>}
        </div>
        {!note.is_template && <button type="button" aria-label={note.pinned_at ? 'Lepas dari favorit' : 'Tambahkan ke favorit'} aria-pressed={Boolean(note.pinned_at)}
          title={note.pinned_at ? 'Lepas dari favorit' : 'Tambahkan ke favorit'}
          onClick={(event) => {
            const next = !note.pinned_at
            if (next && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
              event.currentTarget.animate([{ transform: 'scale(.82)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,0,0,1)' })
            }
            patch.mutate({ id: note.id, body: { pinned: next } }, { onSuccess: (updated) => onMessage(updated.pinned_at ? 'Ditambahkan ke favorit' : 'Dilepas dari favorit'), onError: (error) => onMessage(error.message) })
          }}
          className={`grid size-8 shrink-0 place-items-center rounded-lg transition-transform duration-(--dur-fast) hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent active:scale-90 ${note.pinned_at ? 'text-warn' : 'text-faint hover:text-ink'}`}>
          <Star className={`size-4 ${note.pinned_at ? 'fill-current' : ''}`} />
        </button>}
        <NoteMenu id={note.id} title={save.title} tree={tree} markdown={save.markdown} onDelete={onDelete} onMessage={onMessage} isTemplate={note.is_template} isBuiltin={note.is_builtin} onHistory={() => setHistoryOpen(true)}
          fullWidth={fullWidth} onToggleWidth={toggleWidth} />
      </header>
      <article className="note-page-width mx-auto animate-enter" data-full-width={fullWidth}>
        {save.phase === 'conflict' && (
          <div role="status" className="mb-5 space-y-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
            <p className="font-medium">Catatan ini berubah di tempat lain</p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={resolving} onClick={() => void resolve(false)}>Muat versi terbaru</Button>
              <Button disabled={resolving} onClick={() => void resolve(true)}>Timpa dengan versiku</Button>
            </div>
            <button type="button" className="text-xs text-accent underline" onClick={() => setHistoryOpen(true)}>Lihat riwayat</button>
            <ErrorText error={resolutionError} />
          </div>
        )}
        <div inert={restoring}><NoteCover cover={save.cover} onChange={(cover) => save.change({ cover })} onMessage={onMessage} /></div>
        <div className={save.cover && save.icon ? 'relative -mt-12 ml-4 w-fit' : ''}>
          <NoteIcon value={save.icon} disabled={restoring} onChange={(icon) => save.change({ icon })} />
        </div>
        <textarea
          aria-label="Judul catatan"
          ref={titleRef}
          rows={1}
          placeholder="Tanpa judul"
          value={save.title}
          disabled={restoring}
          onChange={(event) => save.change({ title: event.target.value })}
          onKeyDown={(event) => {
            const isEnd = event.currentTarget.selectionEnd === event.currentTarget.value.length
            if (event.nativeEvent.isComposing || event.shiftKey ||
                (event.key !== 'Enter' && !(event.key === 'ArrowDown' && isEnd))) return
            if (editorRef.current) {
              event.preventDefault()
              editorRef.current.focus()
            }
          }}
          className="mt-3 block min-h-14 w-full resize-none overflow-hidden rounded outline-none text-[40px] font-semibold leading-tight tracking-tight placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent/20"
        />
        <div className="mt-3">
          <NoteProject value={save.project_id} disabled={restoring} onChange={(project_id) => save.change({ project_id })} />
        </div>
        {empty && templates.data?.length ? <div className="mt-5 animate-fade" aria-label="Saran template">
          <p className="mb-2 text-xs font-medium text-muted">Mulai dengan template</p>
          <div className="flex flex-wrap gap-2">
            {templates.data.slice(0, 5).map((template) => <button type="button" key={template.id} disabled={create.isPending}
              onClick={() => void startFromTemplate(template.id)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent/40 hover:bg-accent/5 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50">
              <span aria-hidden>{template.icon || '📋'}</span>{template.title}
            </button>)}
          </div>
        </div> : null}
        <div className="relative mt-6 min-h-32">
          <Suspense fallback={
            <div aria-busy="true" aria-label="Memuat editor" className="space-y-3">
              <div className="h-4 w-5/6 rounded bg-sunken" />
              <div className="h-4 w-2/3 rounded bg-sunken" />
            </div>
          }>
            <NoteEditor
              key={save.reloaded?.version ?? 'editor'}
              note={save.reloaded ?? save.initialEditorNote}
              projectId={save.project_id}
              noteTitle={save.title}
              onChange={editorChanged}
              onHasContent={setHasContent}
              onReturnToTitle={returnToTitle}
              editorRef={editorRef}
              readOnly={restoring}
            />
          </Suspense>
        </div>
        <RelatedNotes kind="note" id={note.id} initial={note.backlinks} />
      </article>
    </div>
    {historyOpen && <Suspense fallback={<aside className="note-history-panel" aria-label="Memuat riwayat versi"><div className="h-12 border-b border-line" /><div className="m-4 h-4 w-2/3 animate-pulse rounded bg-sunken" /></aside>}>
      <NoteHistory id={note.id} current={{ ...(save.reloaded ?? note), content_md: save.markdown(), title: save.title, icon: save.icon }} onClose={() => setHistoryOpen(false)}
        onRestore={setRestoreTarget} restoring={restoring} />
    </Suspense>}
    <Dialog open={restoreTarget !== null} onClose={() => { if (!restoring) setRestoreTarget(null) }} title="Pulihkan versi ini?">
      <p className="text-sm text-muted">Isi catatan saat ini akan diganti. Versi saat ini tetap tersimpan dan bisa dipulihkan kembali.</p>
      <ErrorText error={resolutionError} />
      <div className="mt-4 flex justify-end gap-2"><Button disabled={restoring} onClick={() => setRestoreTarget(null)}>Batal</Button>
        <Button variant="primary" disabled={restoring || !restoreTarget} onClick={() => restoreTarget && void restoreVersion(restoreTarget.id)}>Pulihkan</Button></div>
    </Dialog>
    </div>
  )
}

export default function NoteDetail({ id, tree, autoFocus, onDelete, onMessage }: {
  id: number; tree: NoteSummary[]; autoFocus: boolean; onDelete: () => void; onMessage: (message: string, undo?: () => void) => void
}) {
  const query = useNote(id)
  if (query.data) return <LoadedNote key={id} note={query.data} tree={tree} autoFocus={autoFocus} onDelete={onDelete} onMessage={onMessage} />
  if (query.isError) return <div className="note-page-width mx-auto p-8">
    <ErrorText error={query.error} />
    <Link className="mt-4 inline-block text-sm text-accent underline" to="/catatan">Kembali ke Catatan</Link>
  </div>
  return (
    <div aria-label="Memuat catatan" aria-busy="true">
      <div className="h-12 border-b border-line" />
      <div className="note-page-width mx-auto space-y-4" data-full-width={isFullWidth(id)}>
        <div className="h-7 w-24 rounded bg-sunken" />
        <div className="h-12 w-2/3 rounded-lg bg-sunken" />
        <div className="mt-6 h-4 w-5/6 rounded bg-sunken" />
        <div className="h-4 w-2/3 rounded bg-sunken" />
      </div>
    </div>
  )
}
