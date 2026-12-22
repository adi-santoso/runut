import { BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs, defaultStyleSpecs } from '@blocknote/core'
import { createReactInlineContentSpec as createReactSpec } from '@blocknote/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, unwrap, type Schemas } from '@/api/client'
import { useCapture } from '@/components/capture'
import { noteTitle, useNoteTree } from './hooks'
import { BookOpen, BriefcaseBusiness, CheckSquare, FileText, GitPullRequest, UserRound } from 'lucide-react'

import { noteFileBlock } from './noteFileBlock'
import { noteTable } from './noteTable'
import { copyableStyle } from './CopyableText'

export type MentionKind = Schemas['MentionSuggestion']['kind']
export type MentionSuggestion = Schemas['MentionSuggestion']

const kindIcon = { project: BriefcaseBusiness, person: UserRound, pull_request: GitPullRequest, activity: CheckSquare, decision: FileText, note: BookOpen }
export const MentionIcon = ({ kind, className = 'h-3.5 w-3.5' }: { kind: MentionKind; className?: string }) => {
  const Icon = kindIcon[kind]
  return <Icon className={className} aria-hidden="true" />
}

function MentionContent({ kind, id, label, status = '' }: { kind: MentionKind; id: number; label: string; status?: string }) {
  const navigate = useNavigate()
  const capture = useCapture()
  const tree = useNoteTree()
  const linkedNote = kind === 'note' ? tree.data?.find((note) => note.id === id) : undefined
  const [unavailable, setUnavailable] = useState(false)
  const deleted = unavailable || (kind === 'note' && tree.data !== undefined && !linkedNote)
  const [hovered, setHovered] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  useEffect(() => {
    if (!hovered) { setShowPreview(false); return }
    const timer = window.setTimeout(() => setShowPreview(true), 350)
    return () => clearTimeout(timer)
  }, [hovered])
  const preview = useQuery({
    queryKey: ['mention-preview', kind, id], enabled: showPreview, staleTime: 60_000,
    queryFn: async ({ signal }) => {
      switch (kind) {
        case 'project': return (await unwrap(api.GET('/projects', { signal }))).find((item) => item.id === id) ?? null
        case 'person': return (await unwrap(api.GET('/people', { signal }))).find((item) => item.id === id) ?? null
        case 'pull_request': return unwrap(api.GET('/pull-requests/{id}', { params: { path: { id } }, signal }))
        case 'activity': return unwrap(api.GET('/activities/{id}', { params: { path: { id } }, signal }))
        case 'decision': return unwrap(api.GET('/decisions/{id}', { params: { path: { id } }, signal }))
        case 'note': return unwrap(api.GET('/notes/{id}', { params: { path: { id } }, signal }))
      }
    },
  })
  const detail = preview.data as Record<string, unknown> | undefined
  const summary = detail && ['title', 'summary', 'description', 'status', 'state', 'repository', 'author', 'date', 'project_name']
    .map((key) => detail[key]).filter((value) => typeof value === 'string' && value.trim()).slice(0, 3).join(' · ')
  async function open() {
    if (kind === 'pull_request') capture.openPr(id)
    else if (kind === 'activity') capture.openActivity({ editing: detail as Schemas['Activity'] || await unwrap(api.GET('/activities/{id}', { params: { path: { id } } })) })
    else if (kind === 'decision') capture.openDecision(detail as Schemas['Decision'] || await unwrap(api.GET('/decisions/{id}', { params: { path: { id } } })))
    else if (kind === 'note') navigate(`/catatan/${id}`)
    else navigate(`/timeline?${kind}=${id}`)
  }
  return <span className="note-mention-wrap" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
    <button type="button" title={deleted ? 'Tidak ditemukan' : undefined} className={`note-mention note-mention-${kind}${deleted ? ' note-mention-missing' : ''}`} data-kind={kind} data-id={id} onClick={() => void open().catch(() => setUnavailable(true))}>
      <MentionIcon kind={kind} /> <span>{linkedNote ? noteTitle(linkedNote) : label}</span>
      {kind === 'activity' && status && <span className="note-mention-status">{status === 'done' ? 'selesai' : 'todo'}</span>}
    </button>
    {showPreview && <span role="tooltip" className="note-mention-preview card">
      <strong className="flex items-center gap-2 text-sm"><MentionIcon kind={kind} />{label}</strong>
      <span className="mt-1 block text-xs text-muted">{preview.isLoading ? 'Memuat…' : summary || 'Rincian tidak tersedia'}</span>
    </span>}
  </span>
}

export const mentionLinkPattern = /^(?:runut|catatanku):\/\/(project|person|pull_request|activity|decision|note)\/(\d+)$/

export const MentionInline = createReactSpec({
  type: 'mention',
  propSchema: { kind: { default: 'note' }, id: { default: 0 }, label: { default: '' }, status: { default: '' } },
  content: 'none',
}, {
  render: ({ inlineContent }) => {
    const kind = inlineContent.props.kind as MentionKind
    return <span contentEditable={false}><MentionContent kind={kind} id={inlineContent.props.id} label={inlineContent.props.label} status={inlineContent.props.status} /></span>
  },
  toExternalHTML: ({ inlineContent }) => <a href={`runut://${inlineContent.props.kind}/${inlineContent.props.id}`}>@{inlineContent.props.label}</a>,
  parse: (node) => {
    const href = (node as HTMLAnchorElement).getAttribute('href') || ''
    const match = href.match(mentionLinkPattern)
    return match ? { kind: match[1], id: Number(match[2]), label: (node.textContent || '').replace(/^@/, '') } : undefined
  },
})

export const noteMentionSchema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, file: noteFileBlock, table: noteTable },
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: MentionInline },
  // Satu tombol tetap membungkus teks dengan campuran gaya, misalnya sebagian tebal.
  styleSpecs: { copyable: copyableStyle, ...defaultStyleSpecs },
})

export async function fetchMentionSuggestions(query: string, signal?: AbortSignal) {
  return unwrap(api.GET('/notes/mention-suggestions', { params: { query: { q: query, limit: 30 } }, signal }))
}
