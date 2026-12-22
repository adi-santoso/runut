import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '@/api/client'

export type Note = Schemas['Note']
export type NoteSummary = Schemas['NoteSummary']
export type NotePatch = Schemas['NotePatch']
export type NoteMove = Schemas['NoteMove']
export type NoteVersionSummary = Schemas['NoteVersionSummary']
export type NoteVersion = Schemas['NoteVersion']

export const noteTreeKey = ['notes', 'tree'] as const
export const noteKey = (id: number) => ['notes', id] as const
const trashKey = ['trash'] as const
const structure = { id: 'note-tree' }

export const noteTitle = (note: Pick<NoteSummary, 'title'>) => note.title.trim() || 'Tanpa judul'

export function notePath(note: NoteSummary, byId: Map<number, NoteSummary>) {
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

export async function getNoteTree(signal?: AbortSignal) {
  return (await unwrap(api.GET('/notes', { signal }))).items
}

export function getNote(id: number, signal?: AbortSignal) {
  return unwrap(api.GET('/notes/{id}', { params: { path: { id } }, signal }))
}

export function useNoteVersions(id: number, enabled: boolean) {
  return useQuery({
    queryKey: ['notes', id, 'versions'], enabled,
    queryFn: async ({ signal }) => unwrap(api.GET('/notes/{id}/versions', { params: { path: { id } }, signal })),
  })
}

export function useNoteVersion(id: number, versionId: number | null) {
  return useQuery({
    queryKey: ['notes', id, 'versions', versionId], enabled: versionId !== null,
    queryFn: async ({ signal }) => unwrap(api.GET('/notes/{id}/versions/{versionId}', {
      params: { path: { id, versionId: versionId! } }, signal,
    })),
  })
}

export async function restoreNoteVersion(id: number, versionId: number, version: number) {
  const { data, error, response } = await api.POST('/notes/{id}/versions/{versionId}/restore', {
    params: { path: { id, versionId } }, body: { version },
  })
  if (!data) {
    const problem = error as { title?: string; detail?: string } | undefined
    throw new NoteRequestError(response.status, [problem?.title, problem?.detail].filter(Boolean).join(': ') || 'Gagal memulihkan versi')
  }
  return { note: data, undoVersionId: Number(response.headers.get('X-Undo-Version-Id')) }
}

export function useNoteTree() {
  return useQuery({ queryKey: noteTreeKey, queryFn: ({ signal }) => getNoteTree(signal) })
}

export function useNote(id: number) {
  return useQuery({ queryKey: noteKey(id), queryFn: ({ signal }) => getNote(id, signal) })
}

export class NoteRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export async function patchNote(id: number, body: NotePatch, keepalive = false) {
  const { data, error, response } = await api.PATCH('/notes/{id}', {
    params: { path: { id } }, body: { ...body, source: 'web' }, keepalive,
  })
  if (!data) throw new NoteRequestError(response.status, error?.detail || error?.title || 'Gagal menyimpan catatan')
  return data
}

/** Cache pohon hanya membutuhkan ringkasan. Jangan menyalin dokumen editor ke setiap baris. */
export function updateTreeNote(client: QueryClient, id: number, fields: Partial<NoteSummary>) {
  client.setQueryData<NoteSummary[]>(noteTreeKey, (items) =>
    items?.map((item) => item.id === id ? { ...item, ...fields } : item),
  )
}

const mentionScheme = /(?:runut|catatanku):\/\//

export function cacheNote(client: QueryClient, note: Note) {
  const previous = client.getQueryData<Note>(noteKey(note.id))
  const refsChanged = previous?.content_md !== note.content_md &&
    (mentionScheme.test(previous?.content_md ?? '') || mentionScheme.test(note.content_md))
  client.setQueryData(noteKey(note.id), note)
  const { id, parent_id, position, title, icon, project_id, updated_at, has_children, snippet, is_template, is_builtin,
    pinned_at, pinned_position, opened_at } = note
  updateTreeNote(client, id, { parent_id, position, title, icon, project_id, updated_at, has_children, snippet,
    is_template, is_builtin, pinned_at, pinned_position, opened_at })
  client.setQueryData<NoteSummary[]>(['notes', 'recently-opened'], (items) => items?.map((item) => item.id === id
    ? { ...item, parent_id, title, icon, project_id, updated_at, snippet, is_template, is_builtin, pinned_at, pinned_position, opened_at }
    : item))
  if (refsChanged) void client.invalidateQueries({ queryKey: ['note-backlinks'] })
}

function withChildren(items: NoteSummary[]) {
  const parents = new Set(items.map(({ parent_id }) => parent_id))
  return items.map((item) => ({ ...item, has_children: parents.has(item.id) }))
}

export function subtreeIds(items: NoteSummary[], root: number) {
  const branch = new Set([root])
  const children = new Map<number, number[]>()
  for (const { id, parent_id } of items) {
    if (parent_id === null) continue
    const siblings = children.get(parent_id) ?? []
    siblings.push(id)
    children.set(parent_id, siblings)
  }
  for (const parent of branch) {
    for (const child of children.get(parent) ?? []) branch.add(child)
  }
  return branch
}

function moveLocally(items: NoteSummary[], id: number, body: NoteMove) {
  const note = items.find((item) => item.id === id)
  if (!note) return items
  const parent_id = body.parent_id ?? null
  const siblings = items.filter((item) => item.id !== id && item.parent_id === parent_id)
    .sort((a, b) => a.position - b.position || a.id - b.id)
  const before = siblings.findIndex((item) => item.id === body.before_id)
  const after = siblings.findIndex((item) => item.id === body.after_id)
  siblings.splice(before >= 0 ? before : after >= 0 ? after + 1 : siblings.length, 0, { ...note, parent_id })
  const ordered = new Map(siblings.map((item, index) => [item.id, { ...item, position: index + 1 }]))
  return withChildren(items.map((item) => ordered.get(item.id) ?? item))
}

export function useCreateNote() {
  const client = useQueryClient()
  return useMutation({
    scope: structure,
    mutationFn: async (input: Schemas['NoteCreate']) => {
      await client.cancelQueries({ queryKey: noteTreeKey })
      const note = await unwrap(api.POST('/notes', { body: { ...input, source: 'web' } }))
      const { id, parent_id, position, title, icon, project_id, updated_at, has_children, snippet, is_template, is_builtin,
        pinned_at, pinned_position, opened_at } = note
      client.setQueryData<NoteSummary[]>(noteTreeKey, (items) => items && withChildren([
        ...items, { id, parent_id, position, title, icon, project_id, updated_at, has_children, snippet,
          is_template, is_builtin, pinned_at, pinned_position, opened_at },
      ]))
      cacheNote(client, note)
      return note
    },
  })
}

export function useNoteActions() {
  const client = useQueryClient()
  const syncTree = async () => client.setQueryData(noteTreeKey, await getNoteTree())
  const create = useCreateNote()
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: number; body: NotePatch }) => patchNote(id, body),
    onSuccess: (note) => cacheNote(client, note),
  })
  const move = useMutation({
    scope: structure,
    mutationFn: async ({ id, body }: { id: number; body: NoteMove }) => {
      await client.cancelQueries({ queryKey: noteTreeKey })
      const before = client.getQueryData<NoteSummary[]>(noteTreeKey)
      if (before) client.setQueryData(noteTreeKey, moveLocally(before, id, body))
      try {
        const result = await unwrap(api.POST('/notes/{id}/move', { params: { path: { id } }, body }))
        client.setQueryData(noteTreeKey, result.items)
        await client.invalidateQueries({ queryKey: noteKey(id) })
      } catch (error) {
        if (before) client.setQueryData(noteTreeKey, before)
        throw error
      }
    },
  })
  const remove = useMutation({
    scope: structure,
    mutationFn: async (id: number) => {
      await client.cancelQueries({ queryKey: noteTreeKey })
      const before = client.getQueryData<NoteSummary[]>(noteTreeKey)
      const branch = subtreeIds(before ?? [], id)
      if (before) client.setQueryData(noteTreeKey, withChildren(before.filter((item) => !branch.has(item.id))))
      try {
        await unwrap(api.DELETE('/notes/{id}', { params: { path: { id } } }))
        for (const child of branch) client.removeQueries({ queryKey: noteKey(child) })
        client.setQueryData<NoteSummary[]>(['notes', 'recently-opened'], (items) =>
          items?.filter(({ id }) => !branch.has(id)),
        )
        void client.invalidateQueries({ queryKey: ['notes', 'templates'] })
        await Promise.all([client.invalidateQueries({ queryKey: trashKey }), client.invalidateQueries({ queryKey: ['note-backlinks'] })])
      } catch (error) {
        if (before) client.setQueryData(noteTreeKey, before)
        throw error
      }
    },
  })
  const restore = useMutation({
    scope: structure,
    mutationFn: async (id: number) => {
      await client.cancelQueries({ queryKey: noteTreeKey })
      const note = await unwrap(api.POST('/notes/{id}/restore', { params: { path: { id } } }))
      cacheNote(client, note)
      await Promise.all([syncTree(), client.invalidateQueries({ queryKey: trashKey }), client.invalidateQueries({ queryKey: ['note-backlinks'] })])
      return note
    },
  })
  return { create, patch, move, remove, restore }
}
