import { useEffect, useState } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { matchesNoteDraft } from './noteDraft'
import { cacheNote, getNote, NoteRequestError, noteTreeKey, patchNote, updateTreeNote, type Note, type NotePatch } from './hooks'

export type NoteChanges = Omit<NotePatch, 'version' | 'source'>
type SavePhase = 'idle' | 'saving' | 'saved' | 'failed' | 'conflict'
type Draft = { version: number; fields: NoteChanges; sending?: NoteChanges }
type SaveSnapshot = { phase: SavePhase; title: string; icon: string | null; project_id: number | null; cover: Note['cover'] | null; reloaded?: Note }

class NoteSave {
  private pending: NoteChanges = {}
  private makeContent?: () => NoteChanges
  private sending: NoteChanges = {}
  private timer?: number
  private recovering = false
  private keepRemoteAppendix = false
  private request?: Promise<void>
  private attempts = 0
  private active = false
  private latest: Note
  private listener?: (snapshot: SaveSnapshot) => void
  snapshot: SaveSnapshot

  constructor(private client: QueryClient, note: Note) {
    this.latest = note
    this.snapshot = { phase: 'idle', title: note.title, icon: note.icon, project_id: note.project_id, cover: note.cover ?? null }
    try {
      const stored = sessionStorage.getItem(this.draftKey)
      if (stored) {
        const { version, fields, sending } = JSON.parse(stored) as Draft
        if (version < note.version && matchesNoteDraft(note, fields)) {
          sessionStorage.removeItem(this.draftKey)
          return
        }
        const writeAcknowledged = version + 1 === note.version && sending && matchesNoteDraft(note, sending)
        this.recovering = true
        this.pending = fields
        this.snapshot = {
          title: fields.title ?? note.title,
          icon: fields.icon === undefined ? note.icon : fields.icon || null,
          project_id: fields.project_id === undefined ? note.project_id : fields.project_id,
          cover: fields.cover === undefined ? note.cover ?? null : fields.cover,
          phase: version === note.version || writeAcknowledged ? 'saving' : 'conflict',
        }
      }
    } catch {
      // Penyimpanan lokal mungkin dimatikan di browser.
    }
  }

  get id() {
    return this.latest.id
  }

  private get draftKey() {
    return 'catatanku:note:draft:' + this.id
  }

  private fields() {
    return { ...this.sending, ...this.makeContent?.(), ...this.pending }
  }

  editorNote() {
    try {
      const fields = this.fields()
      if (fields.content) {
        return {
          ...this.latest,
          content: fields.content,
          content_md: fields.content_md ?? '',
          md_appendix: fields.merge_appendix ? '' : this.latest.md_appendix,
        }
      }
    } catch {
      // Bila serialisasi belum tersedia, gunakan versi terakhir yang sudah disimpan.
    }
    return this.latest
  }

  markdown = () => this.fields().content_md ?? this.latest.content_md

  prepareRestore = async () => {
    await this.flush()
    if (this.snapshot.phase === 'conflict' || this.snapshot.phase === 'failed' || this.snapshot.phase === 'saving' ||
      this.request || this.makeContent || Object.keys(this.pending).length) {
      throw new Error(this.snapshot.phase === 'conflict'
        ? 'Selesaikan konflik terlebih dahulu sebelum memulihkan versi.'
        : 'Tunggu sampai perubahan tersimpan sebelum memulihkan versi.')
    }
    return this.latest.version
  }

  private storeDraft() {
    try {
      const fields = this.fields()
      if (Object.keys(fields).length) {
        sessionStorage.setItem(this.draftKey, JSON.stringify({ version: this.latest.version, fields, sending: this.request ? this.sending : undefined }))
        this.recovering = true
      } else if (this.recovering) {
        sessionStorage.removeItem(this.draftKey)
        this.recovering = false
      }
    } catch {
      // Permintaan simpan tetap berjalan bila kuota penyimpanan lokal penuh.
    }
  }

  hide = () => {
    this.storeDraft()
    void this.flush(true)
  }

  get canRelease() {
    return !this.active && !this.request && !this.makeContent && !Object.keys(this.pending).length
  }

  observe(listener: (snapshot: SaveSnapshot) => void, release: () => void) {
    this.active = true
    this.listener = listener
    listener(this.snapshot)
    if (this.snapshot.phase === 'saving' && !this.request) void this.flush()
    return () => {
      this.active = false
      this.listener = undefined
      this.storeDraft()
      void this.flush().finally(release)
    }
  }

  private publish(values: Partial<SaveSnapshot>) {
    const fields = Object.keys(values) as (keyof SaveSnapshot)[]
    if (fields.every((key) => values[key] === this.snapshot[key])) return
    this.snapshot = { ...this.snapshot, ...values }
    this.listener?.(this.snapshot)
  }

  change = (changes: NoteChanges | (() => NoteChanges)) => {
    if (typeof changes === 'function') {
      this.makeContent = changes
      delete this.pending.content
      delete this.pending.content_md
      delete this.pending.content_text
    } else {
      this.pending = { ...this.pending, ...changes }
      const view: Partial<SaveSnapshot> = {}
      if (changes.title !== undefined) view.title = changes.title
      if (changes.icon !== undefined) view.icon = changes.icon || null
      if (changes.project_id !== undefined) view.project_id = changes.project_id
      if (Object.keys(view).length) updateTreeNote(this.client, this.id, view)
      if (changes.cover !== undefined) view.cover = changes.cover
      this.publish(view)
    }
    if (this.snapshot.phase === 'conflict') return
    this.attempts = 0
    this.publish({ phase: 'saving' })
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), typeof changes === 'function' ? 600 : 500)
  }

  flush = (keepalive = false): Promise<void> => {
    if (this.request) return this.request
    if (this.snapshot.phase === 'conflict' || (!this.makeContent && !Object.keys(this.pending).length)) {
      return Promise.resolve()
    }
    window.clearTimeout(this.timer)
    let fields: NoteChanges
    try {
      fields = { ...this.makeContent?.(), ...this.pending }
      if (!this.latest.md_appendix || this.keepRemoteAppendix) delete fields.merge_appendix
    } catch {
      this.publish({ phase: 'failed' })
      return Promise.resolve()
    }
    this.pending = {}
    this.makeContent = undefined
    this.sending = fields
    this.publish({ phase: 'saving' })
    const body = { ...fields, version: this.latest.version }
    const safeKeepalive = keepalive && new TextEncoder().encode(JSON.stringify(body)).length < 64_000
    this.request = patchNote(this.id, body, safeKeepalive)
      .then((note) => {
        this.latest = note
        this.attempts = 0
        cacheNote(this.client, note)
        const view = {
          title: this.pending.title ?? note.title,
          icon: this.pending.icon === undefined ? note.icon : this.pending.icon || null,
          project_id: this.pending.project_id === undefined ? note.project_id : this.pending.project_id,
        }
        updateTreeNote(this.client, this.id, view)
        this.publish({ ...view, cover: this.pending.cover === undefined ? note.cover ?? null : this.pending.cover, phase: this.makeContent || Object.keys(this.pending).length ? 'saving' : 'saved' })
        if (this.snapshot.phase === 'saved') {
          this.timer = window.setTimeout(() => this.publish({ phase: 'idle' }), 1500)
        }
      })
      .catch((error: unknown) => {
        this.pending = { ...fields, ...this.pending }
        // Bila sudah ada perubahan editor lebih baru, serialisasi itu yang harus menang saat dicoba ulang.
        if (this.makeContent) {
          delete this.pending.content
          delete this.pending.content_md
          delete this.pending.content_text
        }
        if (error instanceof NoteRequestError && error.status === 409) {
          this.publish({ phase: 'conflict' })
        } else {
          this.publish({ phase: 'failed' })
          if ((!(error instanceof NoteRequestError) || error.status >= 500) && (this.active || this.attempts < 3)) {
            this.timer = window.setTimeout(() => void this.flush(), Math.min(1000 * 2 ** this.attempts++, 15_000))
          }
        }
      })
      .finally(() => {
        this.request = undefined
        this.sending = {}
        if (this.recovering) this.storeDraft()
        if (this.snapshot.phase === 'saving') void this.flush(keepalive)
      })
    return this.request
  }

  resolve = async (overwrite: boolean) => {
    const latest = await getNote(this.id)
    this.keepRemoteAppendix = overwrite && this.latest.md_appendix !== latest.md_appendix
    this.latest = latest
    if (overwrite) {
      this.publish({ phase: 'saving' })
      this.pending = { ...this.pending, overwrite: true }
      await this.flush()
    } else {
      this.pending = {}
      this.makeContent = undefined
      this.storeDraft()
      cacheNote(this.client, latest)
      this.publish({ phase: 'idle', title: latest.title, icon: latest.icon, project_id: latest.project_id, cover: latest.cover ?? null, reloaded: latest })
    }
  }

  adopt = (note: Note) => {
    window.clearTimeout(this.timer)
    this.latest = note
    this.pending = {}
    this.makeContent = undefined
    this.sending = {}
    this.keepRemoteAppendix = false
    this.storeDraft()
    cacheNote(this.client, note)
    this.publish({ phase: 'idle', title: note.title, icon: note.icon, project_id: note.project_id, cover: note.cover ?? null, reloaded: note })
  }
}

const openNotes = new WeakMap<QueryClient, Map<number, NoteSave>>()

export async function renameNote(client: QueryClient, id: number, title: string) {
  const active = openNotes.get(client)?.get(id)
  if (active) {
    active.change({ title })
    return
  }
  const note = await getNote(id)
  await client.cancelQueries({ queryKey: noteTreeKey })
  updateTreeNote(client, id, { title })
  try {
    cacheNote(client, await patchNote(id, { title, version: note.version }))
  } catch (error) {
    updateTreeNote(client, id, { title: note.title })
    throw error
  }
}

export function useNoteSave(note: Note) {
  const client = useQueryClient()
  const [save] = useState(() => openNotes.get(client)?.get(note.id) ?? new NoteSave(client, note))
  const [snapshot, setSnapshot] = useState(save.snapshot)
  const [initialEditorNote] = useState(() => save.editorNote())
  useEffect(() => {
    const controllers = openNotes.get(client) ?? new Map()
    openNotes.set(client, controllers)
    controllers.set(save.id, save)
    const detach = save.observe(setSnapshot, () => {
      if (save.canRelease && controllers.get(save.id) === save) controllers.delete(save.id)
    })
    const hide = save.hide
    const visibility = () => {
      if (document.visibilityState === 'hidden') hide()
    }
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', visibility)
      detach()
    }
  }, [client, save])
  return { ...snapshot, initialEditorNote, markdown: save.markdown, change: save.change, flush: save.flush, resolve: save.resolve, prepareRestore: save.prepareRestore }
}

export function replaceOpenNote(client: QueryClient, note: Note) {
  openNotes.get(client)?.get(note.id)?.adopt(note)
  cacheNote(client, note)
}
