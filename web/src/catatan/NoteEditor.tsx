import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { PartialBlock } from '@blocknote/core'
import { BlockNoteView } from '@blocknote/mantine'
import { SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import { useNavigate } from 'react-router'
import { useCreateNote, type Note } from './hooks'
import type { NoteChanges } from './noteSave'
import { noteEditorId } from './noteEditorId'
import { MentionIcon, fetchMentionSuggestions, noteMentionSchema, type MentionSuggestion } from './NoteMention'
import { NoteTodo } from './NoteTodo'
import { uploadNoteFile } from './noteUpload'
import { NoteImageLightbox } from './NoteImageLightbox'
import '@blocknote/mantine/style.css'
import './noteEditor.css'

function useEditorTheme() {
  const current = (): 'dark' | 'light' => getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'dark' : 'light'
  const [theme, setTheme] = useState(current)
  useEffect(() => {
    const sync = () => setTheme(current())
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const media = matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', sync)
    sync()
    return () => {
      observer.disconnect()
      media.removeEventListener('change', sync)
    }
  }, [])
  return theme
}

type Props = {
  note: Note
  projectId?: number | null
  noteTitle?: string
  onChange: (serialize: () => NoteChanges) => void
  onHasContent: (hasContent: boolean) => void
  onReturnToTitle: () => void
  editorRef: RefObject<{ focus: () => void } | null>
  readOnly?: boolean
}
type NoteBlock = PartialBlock<typeof noteMentionSchema.blockSchema, typeof noteMentionSchema.inlineContentSchema, typeof noteMentionSchema.styleSchema>

function NoteEditor({ note, projectId = note.project_id, noteTitle = note.title, onChange, onHasContent, onReturnToTitle, editorRef, readOnly = false }: Props) {
  const theme = useEditorTheme()
  const navigate = useNavigate()
  const { mutateAsync: createNote } = useCreateNote()
  const [uploads, setUploads] = useState<Record<string, { filename: string; percent: number }>>({})
  const [uploadError, setUploadError] = useState('')
  const uploadFile = useCallback(async (file: File, blockId?: string) => {
    const key = blockId || crypto.randomUUID()
    setUploads((current) => ({ ...current, [key]: { filename: file.name, percent: 0 } }))
    try {
      const upload = await uploadNoteFile(file, (percent) => setUploads((current) => ({
        ...current, [key]: { filename: file.name, percent },
      })))
      if (upload.mime.startsWith('image/')) await new Promise<void>((resolve) => {
        const image = new Image()
        image.onload = () => resolve()
        image.onerror = () => resolve()
        image.src = upload.url
      })
      return { props: { url: upload.url, name: upload.filename, ...(upload.width ? { previewWidth: Math.min(upload.width, 720) } : { uploadSize: upload.size_bytes }) } }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Unggahan gagal. Coba lagi.')
      window.setTimeout(() => setUploadError(''), 4200)
      throw error
    } finally {
      setUploads((current) => { const next = { ...current }; delete next[key]; return next })
    }
  }, [])
  const editor = useCreateBlockNote({
    dictionary: noteEditorId,
    schema: noteMentionSchema,
    initialContent: note.content?.length ? note.content as NoteBlock[] : undefined,
    domAttributes: { editor: { 'aria-label': 'Isi catatan', 'aria-multiline': 'true' } },
    dropCursor: { color: 'rgb(var(--accent))' },
    uploadFile,
  })
  const initialized = useRef(false)
  const mergeAppendix = useRef(false)
  const [appendixNotice, setAppendixNotice] = useState(false)
  const serialize = useCallback(() => {
    const content = editor.document
    const document = editor.prosemirrorState.doc
    return {
      content,
      content_md: markdownWithMentions(editor, content),
      content_text: document.textBetween(0, document.content.size, '\n', (node) =>
        node.type.name === 'mention' ? String(node.attrs.label || '') : node.type.spec.leafText?.(node) ?? ''),
      ...(mergeAppendix.current ? { merge_appendix: true } : {}),
    }
  }, [editor])

  useLayoutEffect(() => {
    if (initialized.current) return
    const hasBlocks = Boolean(note.content?.length)
    const pendingAppendix = note.md_appendix?.trim()
    const initialMarkdown = hasBlocks ? note.md_appendix : note.content_md
    const parse = (markdown: string): NoteBlock[] => {
      try {
        return restoreMentionLinks(editor.tryParseMarkdownToBlocks(markdown)) as NoteBlock[]
      } catch {
        return [{ type: 'paragraph', content: markdown }]
      }
    }
    let highlighted: string[] = []
    if (initialMarkdown?.trim()) {
      const blocks = parse(initialMarkdown)
      const last = editor.document.at(-1)
      if (blocks.length && last) {
        const inserted = hasBlocks
          ? editor.insertBlocks(blocks, last, 'after')
          : editor.replaceBlocks(editor.document, blocks).insertedBlocks
        if (pendingAppendix) {
          const count = hasBlocks ? inserted.length : parse(note.md_appendix).length
          highlighted = inserted.slice(-count).map((block) => block.id)
        }
      }
    }
    initialized.current = true
    if (pendingAppendix) {
      mergeAppendix.current = true
      onChange(serialize)
      setAppendixNotice(true)
      requestAnimationFrame(() => {
        for (const id of highlighted) {
          editor.domElement?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.add('note-appendix-highlight')
        }
      })
    }
  }, [editor, note, onChange, serialize])

  useEffect(() => {
    if (!appendixNotice) return
    const timer = window.setTimeout(() => setAppendixNotice(false), 1500)
    return () => window.clearTimeout(timer)
  }, [appendixNotice])

  useImperativeHandle(editorRef, () => ({
    focus() {
      const first = editor.document[0]
      if (first) editor.setTextCursorPosition(first, 'start')
      editor.focus()
    },
  }), [editor])

  const suggestionRequest = useRef(0)
  const toMentionItem = (suggestion: MentionSuggestion) => ({
    title: suggestion.label,
    subtext: `${suggestion.kind.replace('_', ' ')} · ${suggestion.sublabel}`,
    icon: <MentionIcon kind={suggestion.kind} />,
    group: suggestion.kind.replace('_', ' '),
    onItemClick: () => {
        editor.insertInlineContent([{ type: 'mention', props: { kind: suggestion.kind, id: suggestion.id, label: suggestion.label, status: '' } }])
    },
  })
  const queryItems = useCallback(async (query: string, onlyNotes = false) => {
    const request = ++suggestionRequest.current
    await new Promise((resolve) => window.setTimeout(resolve, 120))
    if (request !== suggestionRequest.current) return []
    const results = await fetchMentionSuggestions(query).catch(() => [])
    if (request !== suggestionRequest.current) return []
    const matches = onlyNotes ? results.filter((suggestion) => suggestion.kind === 'note') : results
    const rows = matches.map(toMentionItem)
    if (onlyNotes && query.trim()) rows.push({
      title: `Buat halaman “${query.trim()}” di dalam catatan ini`, subtext: 'Halaman baru',
      icon: <MentionIcon kind="note" />, group: 'note',
      onItemClick: async () => {
        const created = await createNote({ parent_id: note.id, title: query.trim(), source: 'web' }).catch(() => null)
        if (!created) return
        editor.insertInlineContent([{ type: 'mention', props: { kind: 'note', id: created.id, label: created.title || 'Tanpa judul', status: '' } }])
        navigate(`/catatan/${created.id}`)
      },
    })
    return rows
  }, [createNote, editor, navigate, note.id])
  const getMentionItems = useCallback((query: string) => queryItems(query), [queryItems])
  const getPageItems = useCallback((query: string) => queryItems(query, true), [queryItems])

  const changed = useCallback(() => {
    if (!initialized.current) return
    onChange(serialize)
    onHasContent(!editor.isEmpty)
  }, [editor, onChange, onHasContent, serialize])

  function onBackspace(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Backspace' || event.nativeEvent.isComposing || !(event.target instanceof HTMLElement)
      || !event.target.closest('.bn-editor[contenteditable="true"]')) return
    const selection = editor.prosemirrorState.selection
    if (!selection.empty || selection.$from.parentOffset !== 0 || selection.$from.parent.content.size !== 0) return
    const block = editor.getTextCursorPosition().block
    if (block.type !== 'paragraph' || block.id !== editor.document[0]?.id) return
    event.preventDefault()
    event.stopPropagation()
    onReturnToTitle()
  }

  return (
    <>
      {appendixNotice && <p className="animate-fade absolute -top-4 text-xs text-muted" role="status">
        {note.source === 'claude' ? 'Isi ditambahkan oleh Claude' : 'Isi tambahan digabung'}
      </p>}
      <NoteImageLightbox><BlockNoteView editor={editor} editable={!readOnly} theme={theme} className="note-editor-theme" data-note-editor
      slashMenu={false} sideMenu={false} formattingToolbar={false} onChange={changed} onKeyDownCapture={onBackspace}>
      <NoteTodo editor={editor} callbacks={{ noteId: note.id, noteTitle, projectId, onError: () => undefined }} />
      <SuggestionMenuController triggerCharacter="@" getItems={getMentionItems} />
      <SuggestionMenuController triggerCharacter="[[" getItems={getPageItems} />
      </BlockNoteView></NoteImageLightbox>
      {Object.entries(uploads).map(([id, upload]) => <div key={id} className="note-upload-progress" role="status" aria-live="polite">
        <span className="min-w-0 truncate">Mengunggah {upload.filename}</span>
        <span className="shrink-0 tabular-nums">{upload.percent}%</span>
        <span className="note-upload-progress-track"><span style={{ width: `${upload.percent}%` }} /></span>
      </div>)}
      {uploadError && <div role="alert" className="note-upload-error">{uploadError}</div>}
    </>
  )
}

function markdownWithMentions(editor: ReturnType<typeof useCreateBlockNote>, blocks: NoteBlock[]) {
  const mentions: { marker: string; target: string }[] = []
  let serial = 0
  const convert = (items: unknown[]): unknown[] => items.map((item) => {
    if (!item || typeof item !== 'object') return item
    const value = item as { type?: string; props?: Record<string, unknown>; content?: unknown; children?: unknown[] }
    if (value.type === 'mention' && value.props) {
      const marker = `https://catatanku-mention-${serial++}.invalid`
      const label = String(value.props.label || '')
      mentions.push({ marker, target: `catatanku://${value.props.kind}/${value.props.id}` })
      return { type: 'link', href: marker, content: `@${label}` }
    }
    return { ...value,
      ...(Array.isArray(value.content) ? { content: convert(value.content) } : {}),
      ...(Array.isArray(value.children) ? { children: convert(value.children) } : {}),
    }
  })
  let output = editor.blocksToMarkdownLossy(convert(blocks) as NoteBlock[])
  for (const mention of mentions) {
    output = output.split(`(${mention.marker})`).join(`(${mention.target})`)
  }
  return output
}

function restoreMentionLinks(blocks: unknown[]): unknown[] {
  return blocks.map((item) => {
    if (!item || typeof item !== 'object') return item
    const value = item as { type?: string; href?: string; content?: unknown; children?: unknown[] }
    if (value.type === 'link' && value.href) {
      const match = value.href.match(/^catatanku:\/\/(project|person|pull_request|activity|decision|note)\/(\d+)$/)
      if (match) {
        const text = typeof value.content === 'string' ? value.content : Array.isArray(value.content)
          ? value.content.map((part) => part && typeof part === 'object' && 'text' in part ? String((part as { text: unknown }).text) : '').join('') : ''
        return { type: 'mention', props: { kind: match[1], id: Number(match[2]), label: text.replace(/^@/, '') } }
      }
    }
    return { ...value,
      ...(Array.isArray(value.content) ? { content: restoreMentionLinks(value.content) } : {}),
      ...(Array.isArray(value.children) ? { children: restoreMentionLinks(value.children) } : {}),
    }
  })
}

export default memo(NoteEditor)
