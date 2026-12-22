import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CheckSquare } from 'lucide-react'
import { filterSuggestionItems, type BlockNoteEditor, type PartialBlock } from '@blocknote/core'
import { SideMenuExtension } from '@blocknote/core/extensions'
import { useBlockNoteEditor, useExtensionState, useComponentsContext, getDefaultReactSlashMenuItems, SuggestionMenuController } from '@blocknote/react'
import { FormattingToolbar, FormattingToolbarController, getFormattingToolbarItems, SideMenu, SideMenuController, AddBlockButton, DragHandleButton, DragHandleMenu, RemoveBlockItem, BlockColorsItem } from '@blocknote/react'
import { api, unwrap, type Activity, type ActivityInput } from '@/api/client'
import { todayISO } from '@/lib'
import { useMeta } from '@/api/hooks'
import { noteMentionSchema } from './NoteMention'
import { CopyableStyleButton } from './CopyableText'
import { noteSlashTitles } from './noteEditorId'

type Editor = BlockNoteEditor<typeof noteMentionSchema.blockSchema, typeof noteMentionSchema.inlineContentSchema, typeof noteMentionSchema.styleSchema>
type NoteBlock = Editor['document'][number]
type MentionProps = { kind?: string; id?: number; label?: string; status?: string }
type TodoCallbacks = { onError: (message: string) => void; noteId: number; noteTitle: string; projectId: number | null; date?: string }

function blockMention(block: { type: string; content?: unknown }) {
  if (block.type !== 'checkListItem' || !Array.isArray(block.content)) return null
  const item = block.content.find((part) => part && typeof part === 'object' && (part as { type?: string }).type === 'mention') as { props?: MentionProps } | undefined
  return item?.props?.kind === 'activity' && item.props.id ? { id: item.props.id, label: item.props.label || 'Todo', status: item.props.status || '' } : null
}

export function checklistText(block: { content?: unknown }): string {
  if (typeof block.content === 'string') return block.content.trim()
  if (!Array.isArray(block.content)) return ''
  return block.content.map((part) => {
    if (!part || typeof part !== 'object') return ''
    const value = part as { type?: string; text?: string; props?: MentionProps }
    return value.type === 'text' ? value.text || '' : value.type === 'mention' ? value.props?.label || '' : ''
  }).join('').trim()
}

function activityInput(activity: Activity, status: 'todo'): ActivityInput {
  return {
    date: activity.date, title: activity.title, category_id: activity.category_id, status,
    start_time: activity.start_time ?? undefined, end_time: activity.end_time ?? undefined,
    duration_min: activity.duration_min ?? undefined, project_id: activity.project_id ?? undefined,
    notes: activity.notes ?? undefined, priority: activity.priority ?? undefined,
    deadline: activity.deadline ?? undefined, end_date: activity.end_date ?? undefined,
    tags: activity.tags ?? undefined, links: activity.links.map(({ url, label }) => ({ url, label: label ?? undefined })),
    person_ids: activity.people.map((person) => person.id), source: 'web',
  }
}

function linkedTodoBlocks(editor: Editor) {
  const collect = (items: NoteBlock[]): { block: NoteBlock; id: number; label: string; status: string }[] => items.flatMap((item) => {
    const mention = blockMention(item)
    const children = (item as NoteBlock & { children?: NoteBlock[] }).children || []
    return [...(mention ? [{ block: item, ...mention }] : []), ...collect(children)]
  })
  return collect(editor.document)
}

function findEditorBlock(editor: Editor, id: string): NoteBlock | undefined {
  const visit = (items: NoteBlock[]): NoteBlock | undefined => {
    for (const block of items) {
      if (block.id === id) return block
      const nested = visit((block as NoteBlock & { children?: NoteBlock[] }).children || [])
      if (nested) return nested
    }
    return undefined
  }
  return visit(editor.document)
}

async function drainTodoUpdates(
  id: number, editor: Editor, queued: Map<number, boolean>, seen: Map<number, boolean>, running: Set<number>,
  client: ReturnType<typeof useQueryClient>, onError: (message: string) => void,
) {
  if (running.has(id)) return
  running.add(id)
  try {
    while (queued.has(id)) {
      const desired = queued.get(id)!
      queued.delete(id)
      if (seen.get(id) === desired) continue
      let activity: Activity
      try {
        activity = await setActivityDone(id, desired) as Activity
      } catch {
        const current = linkedTodoBlocks(editor).find((entry) => entry.id === id)
        if (current) editor.updateBlock(current.block.id, { props: { checked: seen.get(id) ?? !desired } })
        onError('Status todo gagal diubah. Coba lagi.')
        queued.delete(id)
        break
      }
      seen.set(id, desired)
      const current = linkedTodoBlocks(editor).find((entry) => entry.id === id)
      if (current) {
        const checked = Boolean((current.block.props as { checked?: boolean }).checked)
        if (checked !== desired) queued.set(id, checked)
        else if (current.status !== activity.status) {
          editor.updateBlock(current.block.id, { content: [{ type: 'mention', props: { kind: 'activity', id, label: current.label, status: activity.status } }] })
        }
      }
      void client.invalidateQueries()
    }
  } finally {
    running.delete(id)
    if (queued.has(id)) void drainTodoUpdates(id, editor, queued, seen, running, client, onError)
  }
}

async function setActivityDone(id: number, done: boolean) {
  if (done) return unwrap(api.POST('/activities/{id}/complete', { params: { path: { id } } }))
  const current = await unwrap(api.GET('/activities/{id}', { params: { path: { id } } }))
  return unwrap(api.PUT('/activities/{id}', { params: { path: { id } }, body: activityInput(current, 'todo') }))
}

const creatingBlocks = new Set<string>()

export async function createNoteTodo(title: string, options: TodoCallbacks, editor: Editor, replaceBlock?: string) {
  const targetId = replaceBlock || editor.getTextCursorPosition().block.id
  const key = `${options.noteId}:${targetId}`
  if (creatingBlocks.has(key)) return null
  creatingBlocks.add(key)
  try { return await createNoteTodoOnce(title, options, editor, targetId) }
  finally { creatingBlocks.delete(key) }
}

async function createNoteTodoOnce(title: string, options: TodoCallbacks, editor: Editor, targetId: string) {
  const clean = title.trim()
  if (!clean) { options.onError('Tulis judul todo terlebih dahulu.'); return null }
  const targetBefore = findEditorBlock(editor, targetId)
  if (!targetBefore) { options.onError('Blok ini sudah berubah. Todo tidak dibuat.'); return null }
  const targetSnapshot = JSON.stringify(targetBefore)
  const meta = await unwrap(api.GET('/meta'))
  const category = meta.categories.find((item) => item.name === 'Lainnya')
  if (!category) { options.onError('Kategori “Lainnya” tidak tersedia.'); return null }
  const activity = await unwrap(api.POST('/activities', { body: {
    date: options.date || todayISO(), title: clean, category_id: category.id, status: 'todo',
    project_id: options.projectId ?? undefined, notes: `Dari catatan: ${options.noteTitle || 'Tanpa judul'}`,
    links: [{ url: `/catatan/${options.noteId}`, label: `Catatan: ${options.noteTitle || 'Tanpa judul'}` }], source: 'web',
  } }))
  const targetAfter = findEditorBlock(editor, targetId)
  if (!targetAfter || JSON.stringify(targetAfter) !== targetSnapshot) {
    await api.DELETE('/activities/{id}', { params: { path: { id: activity.id } } }).catch(() => undefined)
    options.onError('Blok berubah saat todo dibuat. Isi catatan tetap utuh.')
    return null
  }
  const checklist: PartialBlock<typeof noteMentionSchema.blockSchema, typeof noteMentionSchema.inlineContentSchema, typeof noteMentionSchema.styleSchema> = {
    type: 'checkListItem', props: { checked: false },
    content: [{ type: 'mention', props: { kind: 'activity', id: activity.id, label: clean, status: 'todo' } }],
  }
  editor.updateBlock(targetId, checklist)
  return activity
}

function TodoAction({ callbacks, onMessage, className = '', blockId }: { callbacks: TodoCallbacks; onMessage: (message: string) => void; className?: string; blockId?: string }) {
  const editor = useBlockNoteEditor() as Editor
  const block = blockId ? editor.getBlock(blockId) : editor.getTextCursorPosition().block
  if (!block) return null
  if (block.type !== 'checkListItem' || blockMention(block)) return null
  return <button type="button" className={className} aria-label="Jadikan todo" title="Jadikan todo"
    onMouseDown={(event) => event.preventDefault()}
    onClick={() => void createNoteTodo(checklistText(block), callbacks, editor, block.id).catch(() => onMessage('Todo gagal dibuat. Catatan tetap utuh.'))}>
    <CheckSquare className="h-3.5 w-3.5" /> <span>Jadikan todo</span>
  </button>
}

function CustomFormattingToolbar() {
  const callbacks = useNoteTodoContext()
  return <div className="note-todo-toolbar-wrap">
    <FormattingToolbar>
      <CopyableStyleButton />
      {getFormattingToolbarItems()}
    </FormattingToolbar>
    <TodoAction callbacks={callbacks} onMessage={callbacks.onError} className="note-todo-toolbar-action" />
  </div>
}

function TodoDragHandleMenu() {
  const callbacks = useNoteTodoContext()
  const editor = useBlockNoteEditor() as Editor
  const Components = useComponentsContext()!
  const block = useExtensionState(SideMenuExtension, { editor, selector: (state) => state?.block })
  return <DragHandleMenu>
    <RemoveBlockItem>Hapus blok</RemoveBlockItem>
    <BlockColorsItem>Warna</BlockColorsItem>
    {block?.type === 'checkListItem' && !blockMention(block) && <Components.Generic.Menu.Item className="bn-menu-item"
      onClick={() => void createNoteTodo(checklistText(block), callbacks, editor, block.id).catch(() => callbacks.onError('Todo gagal dibuat. Catatan tetap utuh.'))}>
      <CheckSquare className="h-4 w-4" /> Jadikan todo
    </Components.Generic.Menu.Item>}
  </DragHandleMenu>
}

function CustomSideMenu() {
  return <SideMenu dragHandleMenu={TodoDragHandleMenu}><AddBlockButton /><DragHandleButton dragHandleMenu={TodoDragHandleMenu} /></SideMenu>
}

const TodoContext = createContext<TodoCallbacks | null>(null)

function useNoteTodoContext(): TodoCallbacks {
  const context = useContext(TodoContext)
  if (!context) throw new Error('Todo editor context tidak tersedia')
  return context
}

export function NoteTodo({ editor, callbacks }: { editor: Editor; callbacks: TodoCallbacks }) {
  const client = useQueryClient()
  const meta = useMeta()
  const seen = useRef(new Map<number, boolean>())
  const pending = useRef(new Map<number, boolean>())
  const running = useRef(new Set<number>())
  const [message, setMessage] = useState('')
  const context = useMemo(() => ({ ...callbacks, date: meta.data?.today || callbacks.date, onError: (text: string) => { setMessage(text); callbacks.onError(text) } }), [callbacks, meta.data?.today])

  const linkedBlocks = useCallback(() => linkedTodoBlocks(editor), [editor])

  const refresh = useCallback(async () => {
    for (const entry of linkedBlocks()) {
      if (!seen.current.has(entry.id)) seen.current.set(entry.id, Boolean((entry.block.props as { checked?: boolean }).checked))
      try {
        const activity = await unwrap(api.GET('/activities/{id}', { params: { path: { id: entry.id } } }))
        const done = activity.status === 'done'
        if (pending.current.has(entry.id)) continue
        seen.current.set(entry.id, done)
        if ((entry.block.props as { checked?: boolean }).checked !== done || entry.status !== activity.status) {
          editor.updateBlock(entry.block.id, { props: { checked: done }, content: [{ type: 'mention', props: { kind: 'activity', id: entry.id, label: entry.label, status: activity.status } }] })
        }
      } catch { /* Jangan hilangkan isi catatan bila todo sudah dihapus. */ }
    }
  }, [editor, linkedBlocks])

  useEffect(() => {
    void refresh()
    const focus = () => { if (document.visibilityState === 'visible') void refresh() }
    window.addEventListener('focus', focus)
    document.addEventListener('visibilitychange', focus)
    return () => { window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus) }
  }, [refresh])

  useEffect(() => editor.onChange(() => {
    for (const { block, id } of linkedBlocks()) {
      const checked = Boolean((block.props as { checked?: boolean }).checked)
      const previous = seen.current.get(id)
      if (previous === undefined) { seen.current.set(id, checked); continue }
      if (running.current.has(id)) { pending.current.set(id, checked); continue }
      if (previous === checked) continue
      pending.current.set(id, checked)
      void drainTodoUpdates(id, editor, pending.current, seen.current, running.current, client, context.onError)
    }
  }), [client, context, editor, linkedBlocks])

  const defaultItems = useMemo(() => getDefaultReactSlashMenuItems(editor).filter((item) => noteSlashTitles.has(item.title)), [editor])
  const getSlashItems = useCallback(async (query: string) => {
    const todoCommand = {
      title: 'Todo', subtext: 'Buat todo dari teks yang diketik',
      onItemClick: () => void createNoteTodo(query.replace(/^todo\s*/i, ''), context, editor, editor.getTextCursorPosition().block.id).catch(() => context.onError('Todo gagal dibuat. Catatan tetap utuh.')),
    }
    return query.startsWith('todo') ? [todoCommand] : filterTodoSlashItems(defaultItems, query)
  }, [context, defaultItems, editor])

  return <TodoProvider value={context}>
    <FormattingToolbarController formattingToolbar={CustomFormattingToolbar} />
    <SideMenuController sideMenu={CustomSideMenu} />
    <SuggestionMenuController triggerCharacter="/" getItems={getSlashItems} />
    {message && <div className="note-todo-error" role="alert" onAnimationEnd={() => setMessage('')}>{message}</div>}
  </TodoProvider>
}

export function getDefaultReactSlashMenuItemsForTodo(editor: Editor) {
  return filterTodoSlashItems(getDefaultReactSlashMenuItems(editor), '')
}
function filterTodoSlashItems<T extends { title: string; aliases?: readonly string[] }>(items: T[], query: string) { return filterSuggestionItems(items, query).filter((item) => item.title !== 'Todo') }
function TodoProvider({ value, children }: { value: TodoCallbacks; children: ReactNode }) { return <TodoContext.Provider value={value}>{children}</TodoContext.Provider> }
