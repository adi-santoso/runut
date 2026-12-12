import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Ellipsis, FileText, FolderUp, PanelLeftClose, Pencil, Plus, Sparkles, Star, Trash2 } from 'lucide-react'
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { attachInstruction, extractInstruction, type Instruction } from '@atlaskit/pragmatic-drag-and-drop-hitbox/tree-item'
import type { Schemas } from '@/api/client'
import { Collapse } from '@/components/Collapse'
import { Button, inputCls } from '@/components/ui'
import { noteTitle } from './hooks'

type Note = Schemas['NoteSummary']
type Move = Schemas['NoteMove']

const indent = 14
const expandKey = 'catatanku.notes.expanded'

function initialExpansion(): Set<number> {
  try {
    const expanded: unknown = JSON.parse(localStorage.getItem(expandKey) ?? '[]')
    if (Array.isArray(expanded)) return new Set(expanded.filter((id) => Number.isInteger(id)))
  } catch {
    // Penyimpanan panel bersifat opsional.
  }
  return new Set()
}

type Props = {
  tree: Note[]
  activeId?: number
  projectId: number | null
  filter: ReactNode
  onOpen: (id: number) => void
  onCreate: (parentId?: number) => void
  onRename: (id: number, title: string) => void
  onMove: (id: number, move: Move) => void
  onDelete: (id: number) => void
  onHide: () => void
  creating: boolean
  loading: boolean
  templates?: Note[]
  onTemplates?: () => void
  onPin?: (id: number, pinned: boolean) => void
  onPinOrder?: (id: number, beforeId?: number) => void
}

export function NoteTree({ tree, activeId, projectId, filter, onOpen, onCreate, onRename, onMove, onDelete, onHide, creating, loading,
  templates = [], onTemplates, onPin, onPinOrder }: Props) {
  const [expanded, setExpanded] = useState(initialExpansion)
  const [focusedId, setFocusedId] = useState<number>()
  const [renaming, setRenaming] = useState<number>()
  const [menu, setMenu] = useState<{ id: number; anchor: HTMLElement }>()
  const menuRef = useRef<HTMLDivElement>(null)
  const treeRef = useRef<HTMLUListElement>(null)
  const previousPositions = useRef(new Map<number, DOMRect>())

  const { byId, children } = useMemo(() => {
    const byId = new Map(tree.map((note) => [note.id, note]))
    const children = new Map<number | null, Note[]>()
    for (const note of tree) {
      const siblings = children.get(note.parent_id) ?? []
      siblings.push(note)
      children.set(note.parent_id, siblings)
    }
    for (const siblings of children.values()) {
      siblings.sort((a, b) => a.position - b.position || a.id - b.id)
    }
    return { byId, children }
  }, [tree])

  const activeAncestors = useMemo(() => {
    const ancestors: number[] = []
    let id = activeId === undefined ? null : byId.get(activeId)?.parent_id
    while (id != null && !ancestors.includes(id)) {
      ancestors.push(id)
      id = byId.get(id)?.parent_id
    }
    return ancestors.join(',')
  }, [byId, activeId])

  useEffect(() => {
    if (!activeAncestors) return
    const path = activeAncestors.split(',').map(Number)
    setExpanded((current) => path.every((id) => current.has(id)) ? current : new Set([...current, ...path]))
  }, [activeAncestors, activeId])

  useEffect(() => {
    try { localStorage.setItem(expandKey, JSON.stringify([...expanded])) } catch { /* Pengaturan bersifat opsional. */ }
  }, [expanded])

  const visible = useMemo(() => {
    const result: Note[] = []
    const visit = (parent: number | null) => {
      for (const note of children.get(parent) ?? []) {
        result.push(note)
        if (expanded.has(note.id)) visit(note.id)
      }
    }
    visit(null)
    return result
  }, [children, expanded])

  const tabStop = visible.find((note) => note.id === focusedId)?.id
    ?? visible.find((note) => note.id === activeId)?.id ?? visible[0]?.id

  function setOpen(id: number, open: boolean) {
    setExpanded((current) => {
      if (current.has(id) === open) return current
      const next = new Set(current)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function focusRow(id: number) {
    setFocusedId(id)
    treeRef.current?.querySelector<HTMLElement>(`[data-note-tree-item="${id}"]`)?.focus()
  }

  function closeMenu(restoreFocus = false) {
    if (restoreFocus && menu) focusRow(menu.id)
    setMenu(undefined)
  }

  useEffect(() => {
    if (!menu) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus()
    const onOutside = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !menuRef.current?.contains(target) && !menu.anchor.contains(target)) setMenu(undefined)
    }
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      setMenu(undefined)
    }
    window.addEventListener('pointerdown', onOutside)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('pointerdown', onOutside)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [menu])

  useLayoutEffect(() => {
    if (previousPositions.current.size === 0) return
    const before = previousPositions.current
    previousPositions.current = new Map()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    treeRef.current?.querySelectorAll<HTMLElement>('[data-note-tree-row]').forEach((element) => {
      if (element.closest('[inert]')) return
      const old = before.get(Number(element.dataset.noteTreeRow))
      if (!old) return
      const next = element.getBoundingClientRect()
      const x = old.left - next.left
      const y = old.top - next.top
      if (Math.abs(x) + Math.abs(y) < 1) return
      element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration: 170, easing: 'cubic-bezier(.2,0,0,1)',
      })
    })
  }, [tree])

  function move(id: number, body: Move) {
    const treeRows = treeRef.current?.querySelectorAll<HTMLElement>('[data-note-tree-row]')
    previousPositions.current = new Map(Array.from(treeRows ?? []).filter((element) => !element.closest('[inert]'))
      .map((element) => [Number(element.dataset.noteTreeRow), element.getBoundingClientRect()]))
    onMove(id, body)
  }

  function create(parentId?: number) {
    if (parentId !== undefined) setOpen(parentId, true)
    onCreate(parentId)
  }

  function allowsDrop(source: number, target: Note) {
    let candidate: Note | undefined = target
    while (candidate) {
      if (source === candidate.id) return false
      candidate = candidate.parent_id === null ? undefined : byId.get(candidate.parent_id)
    }
    return true
  }

  function handleDrop(source: number, target: Note, instruction: Instruction) {
    switch (instruction.type) {
      case 'make-child':
        setOpen(target.id, true)
        move(source, { parent_id: target.id })
        break
      case 'reorder-above':
        move(source, { parent_id: target.parent_id, before_id: target.id })
        break
      case 'reorder-below':
        move(source, { parent_id: target.parent_id, after_id: target.id })
        break
      case 'reparent': {
        let targetAtLevel = target
        for (let level = instruction.currentLevel; level > instruction.desiredLevel; level--) {
          const parent = targetAtLevel.parent_id === null ? undefined : byId.get(targetAtLevel.parent_id)
          if (!parent) break
          targetAtLevel = parent
        }
        move(source, { parent_id: targetAtLevel.parent_id, after_id: targetAtLevel.id })
        break
      }
    }
  }

  function keyboard(event: KeyboardEvent<HTMLElement>, note: Note) {
    if (event.currentTarget !== event.target) return
    const offset = visible.findIndex((item) => item.id === note.id)
    const descendants = children.get(note.id) ?? []
    switch (event.key) {
      case 'ArrowDown': if (visible[offset + 1]) focusRow(visible[offset + 1].id); break
      case 'ArrowUp': if (visible[offset - 1]) focusRow(visible[offset - 1].id); break
      case 'Home': if (visible[0]) focusRow(visible[0].id); break
      case 'End': if (visible.at(-1)) focusRow(visible.at(-1)!.id); break
      case 'ArrowRight':
        if (descendants.length && !expanded.has(note.id)) setOpen(note.id, true)
        else if (descendants[0]) focusRow(descendants[0].id)
        break
      case 'ArrowLeft':
        if (descendants.length && expanded.has(note.id)) setOpen(note.id, false)
        else if (note.parent_id !== null) focusRow(note.parent_id)
        break
      case 'Enter':
      case ' ': onOpen(note.id); break
      case 'F2': setRenaming(note.id); break
      case 'ContextMenu':
      case 'F10': {
        if (event.key === 'F10' && !event.shiftKey) return
        const anchor = event.currentTarget.querySelector<HTMLElement>('[data-note-menu]')
        if (anchor) setMenu({ id: note.id, anchor })
        break
      }
      default: return
    }
    event.preventDefault()
  }

  function renderGroup(parent: number | null, depth: number) {
    const siblings = children.get(parent) ?? []
    return siblings.map((note, index) => {
      const hasChildren = Boolean(children.get(note.id)?.length)
      const isOpen = hasChildren && expanded.has(note.id)
      return (
        <li key={note.id} role="none">
          <TreeRow
            note={note}
            depth={depth}
            hasChildren={hasChildren}
            expanded={isOpen}
            last={index === siblings.length - 1}
            active={note.id === activeId}
            muted={projectId !== null && note.project_id !== projectId}
            tabStop={note.id === tabStop}
            editing={renaming === note.id}
            menuOpen={menu?.id === note.id}
            onToggle={() => setOpen(note.id, !isOpen)}
            onFocus={() => setFocusedId(note.id)}
            onOpen={() => onOpen(note.id)}
            onMenu={(anchor) => menu?.id === note.id ? closeMenu(true) : setMenu({ id: note.id, anchor })}
            onCreate={() => create(note.id)}
            onEdit={() => setRenaming(note.id)}
            onEditEnd={(title, restoreFocus) => {
              setRenaming(undefined)
              if (title !== undefined && title !== note.title) onRename(note.id, title)
              if (restoreFocus) requestAnimationFrame(() => focusRow(note.id))
            }}
            onKey={(event) => keyboard(event, note)}
            allowsDrop={(source) => allowsDrop(source, note)}
            onDrop={(source, instruction) => handleDrop(source, note, instruction)}
            onHoverExpand={() => setOpen(note.id, true)}
          >
            {hasChildren && (
              <Collapse open={isOpen} id={`note-subtree-${note.id}`}>
                <ul role="group">{renderGroup(note.id, depth + 1)}</ul>
              </Collapse>
            )}
          </TreeRow>
        </li>
      )
    })
  }

  const menuNote = menu && byId.get(menu.id)
  const anchor = menu?.anchor.getBoundingClientRect()
  const favorites = tree.filter((note) => note.pinned_at).sort((a, b) => (a.pinned_position ?? 0) - (b.pinned_position ?? 0))
  const [templateOpen, setTemplateOpen] = useState(false)
  const [dragFavorite, setDragFavorite] = useState<number>()

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1.5 px-3 py-3">
        <Button variant="primary" onClick={() => create()} disabled={creating || loading} className="min-w-0 flex-1">
          <Plus className="size-4 shrink-0" /> Catatan baru
        </Button>
        <Button variant="secondary" onClick={onTemplates} disabled={loading} className="shrink-0 px-2" title="Buat dari template" aria-label="Buat dari template">
          <Sparkles className="size-4" />
        </Button>
        <Button variant="ghost" onClick={onHide} className="shrink-0 px-2" title="Sembunyikan panel (⌘\\)" aria-label="Sembunyikan panel">
          <PanelLeftClose className="size-4" />
        </Button>
      </div>
      <div className="px-3 pb-2 [&>select]:w-full">{filter}</div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-3">
        {favorites.length > 0 && <section className="mb-3" aria-label="Favorit">
          <h2 className="flex items-center gap-1.5 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-faint"><Star className="size-3 fill-current text-warn" />Favorit</h2>
          <ul className="space-y-0.5" aria-label="Catatan favorit" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            if (event.target !== event.currentTarget) return
            event.preventDefault()
            const id = dragFavorite
            if (id && favorites.at(-1)?.id !== id) onPinOrder?.(id)
            setDragFavorite(undefined)
          }}>
            {favorites.map((note, index) => <li key={note.id} draggable onDragStart={(event) => {
              setDragFavorite(note.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-catatanku-note', String(note.id))
            }} onDragEnd={() => setDragFavorite(undefined)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault()
              const id = dragFavorite
              if (id && id !== note.id) {
                const rect = event.currentTarget.getBoundingClientRect()
                const below = event.clientY > rect.top + rect.height / 2
                const before = below ? favorites[index + 1]?.id : note.id
                if (before !== id) onPinOrder?.(id, before)
              }
              setDragFavorite(undefined)
            }} className={`group/favorite flex items-center gap-1 rounded-md ${dragFavorite === note.id ? 'opacity-40' : ''}`}>
              <button type="button" onClick={() => onOpen(note.id)} title="Alt+↑/↓ untuk mengurutkan favorit" onKeyDown={(event) => {
                if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
                event.preventDefault()
                const target = event.key === 'ArrowUp' ? favorites[index - 1]?.id : favorites[index + 2]?.id
                if (event.key === 'ArrowUp' && target !== undefined) onPinOrder?.(note.id, target)
                else if (event.key === 'ArrowDown' && index < favorites.length - 1) onPinOrder?.(note.id, target)
              }} className={`flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent ${activeId === note.id ? 'bg-accent/10 text-accent' : 'text-muted'}`}>
                <Star className="size-3.5 shrink-0 fill-current text-warn" aria-hidden /><span aria-hidden>{note.icon || '📄'}</span><span className="truncate">{noteTitle(note)}</span>
              </button>
              <button type="button" aria-label={`Lepas favorit ${noteTitle(note)}`} title="Lepas dari favorit" className="rounded p-1 text-faint opacity-0 hover:bg-sunken hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent group-hover/favorite:opacity-100 [@media(hover:none)]:opacity-100" onClick={() => onPin?.(note.id, false)}><Star className="size-3.5" /></button>
            </li>)}
          </ul>
          <p className="px-2 pt-1 text-[10px] text-faint">Seret atau tekan Alt+↑/↓ untuk mengurutkan</p>
        </section>}
        {loading ? (
          <div aria-label="Memuat daftar catatan" className="space-y-2 p-2">
            {[66, 78, 50, 70].map((width) => <div key={width} className="h-5 animate-pulse rounded bg-sunken" style={{ width: `${width}%` }} />)}
          </div>
        ) : tree.length === 0 ? (
          <p className="px-2 py-3 text-xs text-faint">Belum ada halaman.</p>
        ) : (
          <ul role="tree" aria-label="Pohon halaman Catatan" ref={treeRef}>{renderGroup(null, 0)}</ul>
        )}
        <section className="mt-3 border-t border-line pt-2" aria-label="Template">
          <button type="button" aria-expanded={templateOpen} onClick={() => setTemplateOpen((value) => !value)} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-semibold text-muted hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent">
            <span>Template <span className="font-normal text-faint">{templates.length || ''}</span></span><ChevronRight className={`size-3.5 transition-transform ${templateOpen ? 'rotate-90' : ''}`} />
          </button>
          {templateOpen && <div className="mt-1 space-y-0.5">
            {templates.map((template) => <button type="button" key={template.id} onClick={() => onOpen(template.id)} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs text-muted hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent">
              <span aria-hidden>{template.icon || '📋'}</span><span className="truncate">{noteTitle(template)}</span>
            </button>)}
            {!templates.length && <p className="px-2 py-2 text-xs text-faint">Belum ada template.</p>}
            <button type="button" onClick={onTemplates} className="w-full rounded-md px-2 py-1.5 text-left text-xs text-accent hover:bg-accent/10 focus-visible:ring-2 focus-visible:ring-accent">Kelola / buat dari template…</button>
          </div>}
        </section>
      </div>
      <p className="border-t border-line px-3 py-2 text-[11px] text-faint">
        <kbd>⌘&#92;</kbd> panel · <kbd>⌘⇧.</kbd> salin tautan · <kbd>F2</kbd> ganti nama
      </p>
      {menu && menuNote && anchor && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="Aksi halaman"
          className="note-tree-menu card fixed z-50 flex w-48 flex-col gap-0.5 rounded-xl p-1 text-sm"
          style={{ left: Math.max(8, Math.min(anchor.right - 192, window.innerWidth - 200)), top: Math.max(8, Math.min(anchor.bottom + 4, window.innerHeight - 154)) }}
          onKeyDown={(event) => {
            const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
            const last = buttons.length - 1
            if (event.key === 'Escape' || event.key === 'Tab') {
              event.preventDefault()
              event.stopPropagation()
              closeMenu(true)
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
              event.preventDefault()
              const next = { ArrowDown: (index + 1) % buttons.length, ArrowUp: (index < 1 ? last : index - 1), Home: 0, End: last }[event.key]
              buttons[next]?.focus()
            }
          }}
        >
          <MenuItem icon={Pencil} action={() => { closeMenu(); setRenaming(menuNote.id) }}>Ganti nama</MenuItem>
          <MenuItem icon={Star} action={() => { closeMenu(true); onPin?.(menuNote.id, !menuNote.pinned_at) }}>{menuNote.pinned_at ? 'Lepas dari favorit' : 'Tambahkan ke favorit'}</MenuItem>
          <MenuItem icon={Plus} action={() => { closeMenu(); create(menuNote.id) }} disabled={creating}>Tambah halaman di dalam</MenuItem>
          <MenuItem icon={FolderUp} action={() => { closeMenu(true); move(menuNote.id, { parent_id: null }) }} disabled={menuNote.parent_id === null}>Pindahkan ke akar</MenuItem>
          <MenuItem icon={Trash2} action={() => { closeMenu(true); onDelete(menuNote.id) }} danger>Hapus</MenuItem>
        </div>,
        document.body,
      )}
    </div>
  )
}

function MenuItem({ icon: Icon, action, children, danger, disabled }: {
  icon: typeof Plus
  action: () => void
  children: string
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button role="menuitem" tabIndex={-1} type="button" onClick={action} disabled={disabled}
      className={`flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-sunken focus-visible:bg-sunken disabled:opacity-40 ${danger ? 'text-bad' : 'text-ink'}`}>
      <Icon className="size-3.5 shrink-0" /> {children}
    </button>
  )
}

type RowProps = {
  note: Note
  depth: number
  expanded: boolean
  hasChildren: boolean
  last: boolean
  active: boolean
  tabStop: boolean
  editing: boolean
  muted: boolean
  menuOpen: boolean
  onToggle: () => void
  onFocus: () => void
  onOpen: () => void
  onMenu: (anchor: HTMLElement) => void
  onCreate: () => void
  onEdit: () => void
  onEditEnd: (title?: string, restoreFocus?: boolean) => void
  onKey: (event: KeyboardEvent<HTMLElement>) => void
  allowsDrop: (source: number) => boolean
  onDrop: (source: number, instruction: Instruction) => void
  onHoverExpand: () => void
  children: React.ReactNode
}

function TreeRow(props: RowProps) {
  const {
    note, depth, expanded, hasChildren, active, muted, tabStop, editing, menuOpen, children, onToggle, onFocus,
    onOpen, onMenu, onCreate, onEdit, onEditEnd, onKey,
  } = props
  const row = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props
  const [dragging, setDragging] = useState(false)
  const [instruction, setInstruction] = useState<Instruction | null>(null)
  const editor = useRef<HTMLInputElement>(null)
  const title = note.title || 'Tanpa judul'
  const pad = Math.min(depth, 10) * indent

  useEffect(() => {
    if (editing) {
      editor.current?.focus()
      editor.current?.select()
    }
  }, [editing])

  useEffect(() => {
    const element = row.current
    if (!element) return
    let expandTimer: number | undefined
    const track = (next: Instruction | null) => {
      setInstruction(next)
      if (next?.type === 'make-child' && latest.current.hasChildren && !latest.current.expanded) {
        expandTimer ??= window.setTimeout(() => { latest.current.onHoverExpand(); expandTimer = undefined }, 500)
      } else {
        window.clearTimeout(expandTimer)
        expandTimer = undefined
      }
    }
    return combine(
      () => window.clearTimeout(expandTimer),
      draggable({
        element,
        canDrag: ({ input }) => {
          const target = document.elementFromPoint(input.clientX, input.clientY)
          return !latest.current.editing && !target?.closest('button, input')
        },
        getInitialData: () => ({ noteId: note.id }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => typeof source.data.noteId === 'number' && latest.current.allowsDrop(source.data.noteId),
        getDropEffect: () => 'move',
        getData: ({ input }) => attachInstruction({}, {
          element,
          input,
          currentLevel: Math.min(latest.current.depth, 10),
          indentPerLevel: indent,
          mode: latest.current.last ? 'last-in-group' : 'standard',
        }),
        onDragEnter: ({ self }) => track(extractInstruction(self.data)),
        onDrag: ({ self }) => track(extractInstruction(self.data)),
        onDragLeave: () => track(null),
        onDrop: ({ self, source }) => {
          track(null)
          const next = extractInstruction(self.data)
          if (next && typeof source.data.noteId === 'number') latest.current.onDrop(source.data.noteId, next)
        },
      }),
    )
  }, [note.id])

  const dropLine = instruction && ['reorder-above', 'reorder-below', 'reparent'].includes(instruction.type)
  return (
    <div role="treeitem" aria-level={depth + 1} aria-expanded={hasChildren ? expanded : undefined}
      aria-selected={active} aria-label={title} data-note-tree-item={note.id} tabIndex={tabStop ? 0 : -1}
      onKeyDown={onKey} onFocus={(event) => event.currentTarget === event.target && onFocus()}
      className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70">
      <div ref={row} data-note-tree-row={note.id} data-dragging={dragging}
        className="group/note relative min-w-0 rounded-md py-px transition-opacity data-[dragging=true]:opacity-45"
        style={{ paddingInlineStart: pad }}>
        {depth > 0 && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-l border-line/70" style={{ left: pad - 4 }} />}
        <div
          className={`relative flex h-8 min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-sm ${active ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-sunken hover:text-ink'} ${muted ? 'opacity-60 hover:opacity-100' : ''} ${instruction?.type === 'make-child' ? 'ring-1 ring-inset ring-accent bg-accent/15' : ''}`}
          onClick={onOpen}
          onDoubleClick={(event) => { if (!(event.target instanceof Element && event.target.closest('button, input'))) onEdit() }}
          title={title}
        >
          <button
            type="button" tabIndex={-1} aria-label={expanded ? 'Tutup subhalaman' : 'Buka subhalaman'}
            aria-controls={hasChildren ? `note-subtree-${note.id}` : undefined} disabled={!hasChildren}
            className={`grid size-5 shrink-0 place-items-center rounded hover:bg-sunken ${!hasChildren ? 'invisible' : ''}`}
            onClick={(event) => { event.stopPropagation(); onToggle() }}
          > <ChevronRight className={`size-3.5 transition-transform duration-(--dur-fast) ${expanded ? 'rotate-90' : ''}`} /> </button>
          {note.icon ? <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-[13px] leading-none">{note.icon}</span> : <FileText className="size-4 shrink-0 opacity-70" aria-hidden="true" />}
          {editing ? (
            <form className="min-w-0 flex-1" onClick={(event) => event.stopPropagation()} onSubmit={(event) => {
              event.preventDefault()
              onEditEnd(editor.current?.value.trim(), true)
            }}>
              <input ref={editor} defaultValue={note.title} aria-label="Judul halaman" className={`${inputCls} h-6 rounded-sm px-1.5 py-0`}
                onBlur={() => onEditEnd()} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onEditEnd(undefined, true) } }} />
            </form>
          ) : <span className={`min-w-0 flex-1 truncate select-none ${note.title ? '' : 'text-faint'}`}>{title}</span>}
          {!editing && (
            <span className={`flex min-w-0 shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/note:opacity-100 group-focus-within/note:opacity-100 [@media(hover:none)]:opacity-100 ${menuOpen ? 'opacity-100' : ''}`}>
              <button type="button" tabIndex={-1} aria-label="Tambah subhalaman" title="Tambah subhalaman" className="grid size-5 place-items-center rounded hover:bg-sunken"
                onClick={(event) => { event.stopPropagation(); onCreate() }}>
                <Plus className="size-3.5" />
              </button>
              <button type="button" tabIndex={-1} aria-label="Aksi halaman" title="Aksi halaman" aria-haspopup="menu" aria-expanded={menuOpen}
                data-note-menu className="grid size-5 place-items-center rounded hover:bg-sunken" onClick={(event) => { event.stopPropagation(); onMenu(event.currentTarget) }}>
                <Ellipsis className="size-3.5" />
              </button>
            </span>
          )}
        </div>
        {dropLine && (
          <span aria-hidden="true" className={`pointer-events-none absolute right-1 z-10 h-0.5 rounded bg-accent ${instruction.type === 'reorder-above' ? 'top-0' : 'bottom-0'}`}
            style={{ left: (instruction.type === 'reparent' ? instruction.desiredLevel * indent : pad) + 6 }} />
        )}
      </div>
      {children}
    </div>
  )
}
