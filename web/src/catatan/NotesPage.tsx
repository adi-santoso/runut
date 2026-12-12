import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { PanelLeftOpen } from 'lucide-react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { api, unwrap, type Schemas } from '@/api/client'
import { Button, Dialog, ErrorText } from '@/components/ui'
import { ProjectFilter } from '@/period'
import { notesForProject } from './NoteProject'
import NoteDetail from './NoteDetail'
import NotesHome from './NotesHome'
import { NoteToast } from './NoteToast'
import { NoteTree } from './NoteTree'
import { subtreeIds, useNoteActions, useNoteTree, type NoteSummary } from './hooks'
import { NoteTemplateGallery, useNoteTemplates } from './NoteTemplateGallery'
import { renameNote } from './noteSave'
import './notes-layout.css'

const desktop = '(min-width: 64rem)'
const storageKey = 'catatanku.notes.panel'
const projectStorageKey = 'catatanku.notes.project'

function preferredProject() {
  try {
    return localStorage.getItem(projectStorageKey) ?? 'all'
  } catch {
    return 'all'
  }
}
const panelMin = 200
const panelMax = 400
const clampWidth = (value: number) => Math.min(panelMax, Math.max(panelMin, value))

function readPreferences(): { width: number; open: boolean } {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored) {
      const { width, open } = JSON.parse(stored)
      return {
        width: typeof width === 'number' && Number.isFinite(width) ? clampWidth(width) : 256,
        open: typeof open === 'boolean' ? open : true,
      }
    }
  } catch {
    // Pengaturan bersifat opsional.
  }
  return { width: 256, open: true }
}

export default function NotesPage() {
  const { id: param } = useParams()
  const activeId = param && /^\d+$/.test(param) && Number.isSafeInteger(Number(param)) && Number(param) > 0 ? Number(param) : undefined
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [storedProject, setStoredProject] = useState(preferredProject)
  const rawProject = params.get('project') ?? storedProject
  const projectId = /^\d+$/.test(rawProject) && Number.isSafeInteger(Number(rawProject)) && Number(rawProject) > 0 ? Number(rawProject) : null
  const client = useQueryClient()
  const list = useNoteTree()
  const templates = useNoteTemplates()
  const { create, move, remove, restore } = useNoteActions()
  const tree = list.data ?? []
  const filteredTree = useMemo(() => notesForProject(tree, projectId), [tree, projectId])
  const [focusTitle, setFocusTitle] = useState<number>()
  const [preferences, setPreferences] = useState(readPreferences)
  const [narrow, setNarrow] = useState(() => !matchMedia(desktop).matches)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [resizing, setResizing] = useState(false)
  const [deleting, setDeleting] = useState<Schemas['NoteSummary']>()
  const [templateGallery, setTemplateGallery] = useState(false)
  const [deleteError, setDeleteError] = useState<unknown>()
  const [toast, setToast] = useState<{ id: number; message: string; undo?: () => void }>()
  const nextToastId = useRef(0)
  const content = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLDivElement>(null)
  const resizeStart = useRef<{ x: number; width: number }>(null)
  const panelOpen = narrow ? drawerOpen : preferences.open

  useEffect(() => {
    const media = matchMedia(desktop)
    const onChange = () => {
      setNarrow(!media.matches)
      if (media.matches) setDrawerOpen(false)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(preferences)) } catch { /* Pengaturan bersifat opsional. */ }
  }, [preferences])

  useEffect(() => {
    if (narrow && drawerOpen) panel.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
  }, [drawerOpen, narrow])

  useEffect(() => {
    if (params.has('project')) {
      const value = projectId === null ? 'all' : String(projectId)
      setStoredProject(value)
      try { localStorage.setItem(projectStorageKey, value) } catch { /* Pengaturan bersifat opsional. */ }
    }
  }, [params, projectId])

  function setProject(value: string | null) {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      next.set('project', value ?? 'all')
      return next
    })
  }

  function setWidth(width: number) {
    setPreferences((current) => ({ ...current, width: clampWidth(width) }))
  }

  function resize(event: PointerEvent<HTMLDivElement>) {
    if (!resizeStart.current) return
    setWidth(resizeStart.current.width + event.clientX - resizeStart.current.x)
  }

  function setOpen(open: boolean) {
    if (narrow) setDrawerOpen(open)
    else setPreferences((current) => ({ ...current, open }))
  }

  function hidePanel() {
    setOpen(false)
    requestAnimationFrame(() => toggle.current?.querySelector('button')?.focus())
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.code === 'Backslash') {
        event.preventDefault()
        if (panelOpen) hidePanel()
        else setOpen(true)
      }
      if (narrow && drawerOpen && event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) {
        event.preventDefault()
        hidePanel()
      }
      if (narrow && drawerOpen && event.key === 'Tab' && !event.defaultPrevented && panel.current?.contains(document.activeElement)) {
        const focusable = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"], input'))
          .filter((element) => element.tabIndex >= 0 && !element.closest('[inert]'))
        if (!focusable.length) return
        if (event.shiftKey && document.activeElement === focusable[0]) {
          event.preventDefault()
          focusable.at(-1)?.focus()
        } else if (!event.shiftKey && document.activeElement === focusable.at(-1)) {
          event.preventDefault()
          focusable[0]?.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function announce(message: string, undo?: () => void) {
    setToast({ id: ++nextToastId.current, message, undo })
  }

  function showError(error: unknown) {
    announce(error instanceof Error ? error.message : 'Perubahan gagal. Coba lagi.')
  }

  function open(id: number, focus = false) {
    setFocusTitle(focus ? id : undefined)
    navigate({ pathname: `/catatan/${id}`, search: location.search })
    if (narrow && drawerOpen) {
      setDrawerOpen(false)
      if (!focus) requestAnimationFrame(() => content.current?.focus())
    }
  }

  async function createPage(parent_id?: number) {
    try {
      const note = await create.mutateAsync({ parent_id, source: 'web' })
      open(note.id, true)
    } catch (error) {
      showError(error)
    }
  }

  async function setPinned(id: number, pinned: boolean) {
    const before = client.getQueryData<NoteSummary[]>(['notes', 'tree'])
    client.setQueryData<NoteSummary[]>(['notes', 'tree'], (items) => items?.map((item) => item.id === id ? {
      ...item, pinned_at: pinned ? new Date().toISOString() : null,
      pinned_position: pinned ? Math.max(-1, ...(items ?? []).map((row) => row.pinned_position ?? -1)) + 1 : null,
    } : item))
    try {
      const note = await unwrap(api.PATCH('/notes/{id}', { params: { path: { id } }, body: { pinned, source: 'web' } }))
      client.setQueryData<NoteSummary[]>(['notes', 'tree'], (items) => items?.map((item) => item.id === id ? { ...item, ...note } : item))
      announce(pinned ? 'Ditambahkan ke favorit' : 'Dilepas dari favorit')
    } catch (error) {
      if (before) client.setQueryData(['notes', 'tree'], before)
      showError(error)
    }
  }

  async function orderPin(id: number, before_id?: number) {
    try {
      const result = await unwrap(api.POST('/notes/{id}/pin-order', { params: { path: { id } }, body: { before_id } }))
      client.setQueryData(['notes', 'tree'], result.items)
    } catch (error) { showError(error) }
  }

  function requestDelete(id: number) {
    const note = tree.find((item) => item.id === id) ?? templates.data?.find((item) => item.id === id)
    if (note && !note.is_builtin) {
      setDeleteError(undefined)
      setDeleting(note)
    }
  }

  async function deletePage() {
    if (!deleting) return
    const note = deleting
    const subtree = subtreeIds(tree, note.id)
    try {
      await remove.mutateAsync(note.id)
      setDeleting(undefined)
      if (activeId !== undefined && subtree.has(activeId)) {
        navigate(note.parent_id === null ? '/catatan' : `/catatan/${note.parent_id}`, { replace: true })
        setFocusTitle(undefined)
      }
      announce('Dipindah ke sampah', () => {
        void restore.mutateAsync(note.id).then(() => announce('Catatan dipulihkan'), showError)
      })
    } catch (error) {
      setDeleteError(error)
    }
  }

  const childCount = deleting ? subtreeIds(tree, deleting.id).size - 1 : 0

  return (
    <>
      <div
        className="notes-shell relative isolate min-h-0 overflow-hidden rounded-xl border border-line bg-surface/45"
        data-open={panelOpen}
        data-resizing={resizing}
        style={{ '--notes-panel-width': `${preferences.width}px` } as CSSProperties}
      >
        <button
          type="button"
          className="notes-drawer-backdrop fixed inset-0 z-30 cursor-default bg-bg/65 backdrop-blur-sm lg:hidden"
          data-open={drawerOpen}
          tabIndex={-1}
          aria-hidden="true"
          onClick={hidePanel}
        />
        <div className="notes-panel-wrap relative min-h-0 min-w-0">
          <aside
            ref={panel}
            id="notes-panel"
            role={narrow ? 'dialog' : undefined}
            aria-modal={narrow && panelOpen ? true : undefined}
            aria-label="Panel Catatan"
            inert={!panelOpen}
            className="notes-panel z-40 h-full border-r border-line lg:z-auto"
          >
            <NoteTree
              tree={filteredTree}
              projectId={projectId}
              filter={<ProjectFilter value={projectId === null ? null : String(projectId)} onChange={setProject} />}
              activeId={activeId}
              onOpen={open}
              onCreate={(parentId) => void createPage(parentId)}
              onRename={(id, title) => { void renameNote(client, id, title).catch(showError) }}
              onMove={(id, body) => { void move.mutateAsync({ id, body }).catch(showError) }}
              onDelete={requestDelete}
              onHide={hidePanel}
              loading={list.isPending}
              creating={create.isPending}
              templates={templates.data ?? []}
              onTemplates={() => setTemplateGallery(true)}
              onPin={(id, pinned) => void setPinned(id, pinned)}
              onPinOrder={(id, beforeId) => void orderPin(id, beforeId)}
            />
          </aside>
          <div
            role="separator"
            tabIndex={panelOpen && !narrow ? 0 : -1}
            aria-label="Lebar panel Catatan"
            aria-orientation="vertical"
            aria-valuemin={panelMin}
            aria-valuemax={panelMax}
            aria-valuenow={preferences.width}
            className="absolute inset-y-0 right-0 z-10 hidden w-2 translate-x-1/2 cursor-col-resize touch-none rounded-sm outline-none hover:bg-accent/25 focus-visible:bg-accent/35 data-[active=true]:bg-accent/40 lg:block"
            data-active={resizing}
            inert={!panelOpen || narrow}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              resizeStart.current = { x: event.clientX, width: preferences.width }
              setResizing(true)
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={resize}
            onLostPointerCapture={() => { resizeStart.current = null; setResizing(false) }}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              setWidth(preferences.width + (event.key === 'ArrowRight' ? 10 : -10))
            }}
          />
        </div>
        <div ref={content} tabIndex={-1} className="notes-content min-h-0 min-w-0 overflow-y-auto pb-14 outline-none lg:pb-0" inert={narrow && drawerOpen}>
          <div ref={toggle} className="sticky top-0 z-20 flex items-center border-b border-line bg-surface/80 px-3 py-1.5 backdrop-blur-lg" hidden={!narrow && panelOpen}>
            <Button
              variant="ghost"
              aria-controls="notes-panel"
              aria-expanded={panelOpen}
              title="Tampilkan panel (⌘\\)"
              className="px-2 py-1"
              onClick={() => setOpen(!panelOpen)}
            >
              <PanelLeftOpen className="size-4" /> Pohon halaman
            </Button>
          </div>
          {list.isError && (
            <div className="mx-auto flex max-w-[760px] items-center gap-2 px-5 py-3">
              <ErrorText error={list.error} />
              <Button onClick={() => void list.refetch()}>Coba lagi</Button>
            </div>
          )}
          {param === undefined ? (
            <NotesHome tree={tree} projectId={projectId} loading={list.isPending} onCreate={() => { if (!create.isPending) void createPage() }} onTemplates={() => setTemplateGallery(true)} />
          ) : activeId === undefined ? (
            <div className="mx-auto max-w-[760px] space-y-4 px-5 py-8">
              <p className="text-sm text-muted">Catatan tidak ditemukan.</p>
              <Button onClick={() => navigate('/catatan')}>Kembali ke Catatan</Button>
            </div>
          ) : (
            <NoteDetail key={activeId} id={activeId} tree={tree} autoFocus={focusTitle === activeId || location.state?.focusNoteTitle === true} onDelete={() => requestDelete(activeId)} onMessage={announce} />
          )}
        </div>
      </div>
      <Dialog
        open={deleting !== undefined}
        onClose={() => { if (!remove.isPending) setDeleting(undefined) }}
        title="Pindahkan ke sampah?"
      >
        <p className="mb-4 text-sm text-muted">
          “{deleting?.title || 'Tanpa judul'}”{childCount > 0 ? ` dan ${childCount} subhalaman` : ''} akan dipindahkan ke Sampah.
        </p>
        <ErrorText error={deleteError} />
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setDeleting(undefined)} disabled={remove.isPending}>Batal</Button>
          <Button variant="danger" onClick={() => void deletePage()} disabled={remove.isPending}>
            {remove.isPending ? 'Memindahkan…' : 'Pindahkan ke sampah'}
          </Button>
        </div>
      </Dialog>
      <NoteTemplateGallery open={templateGallery} onClose={() => setTemplateGallery(false)} onCreated={(id) => open(id, true)} />
      {toast && <NoteToast key={toast.id} message={toast.message} onUndo={toast.undo} onDismiss={() => setToast(undefined)} />}
    </>
  )
}
