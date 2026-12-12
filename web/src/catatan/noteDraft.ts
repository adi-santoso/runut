import type { Note, NotePatch } from './hooks'

type DraftChanges = Omit<NotePatch, 'version' | 'source'>

function stableJSON(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJSON).join(',') + ']'
  if (value && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([name, item]) => JSON.stringify(name) + ':' + stableJSON(item)).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'undefined'
}

export function matchesNoteDraft(note: Note, fields: DraftChanges) {
  if (fields.title !== undefined && fields.title.trim() !== note.title) return false
  if (fields.icon !== undefined && (fields.icon || null) !== note.icon) return false
  if (fields.project_id !== undefined && fields.project_id !== note.project_id) return false
  if (fields.content !== undefined && stableJSON(fields.content) !== stableJSON(note.content)) return false
  if (fields.merge_appendix && note.md_appendix) return false
  if (fields.cover !== undefined && stableJSON(fields.cover) !== stableJSON(note.cover ?? null)) return false
  if (fields.content_md !== undefined && fields.content_md !== note.content_md) return false
  return true
}
