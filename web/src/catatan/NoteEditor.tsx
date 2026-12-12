import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { filterSuggestionItems, type PartialBlock } from '@blocknote/core'
import { BlockNoteView } from '@blocknote/mantine'
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import { useNavigate } from 'react-router'
import { useCreateNote, type Note } from './hooks'
import type { NoteChanges } from './noteSave'
import { noteEditorId, noteSlashTitles } from './noteEditorId'
import { MentionIcon, fetchMentionSuggestions, noteMentionSchema, type MentionSuggestion } from './NoteMention'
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
  onChange: (serialize: () => NoteChanges) => void
  onReturnToTitle: () => void
  editorRef: RefObject<{ focus: () => void } | null>
}
type NoteBlock = PartialBlock<typeof noteMentionSchema.blockSchema, typeof noteMentionSchema.inlineContentSchema, typeof noteMentionSchema.styleSchema>

function NoteEditor({ note, onChange, onReturnToTitle, editorRef }: Props) {
  const theme = useEditorTheme()
  const navigate = useNavigate()
  const { mutateAsync: createNote } = useCreateNote()
  const editor = useCreateBlockNote({
    dictionary: noteEditorId,
    schema: noteMentionSchema,
    initialContent: note.content?.length ? note.content as NoteBlock[] : undefined,
    domAttributes: { editor: { 'aria-label': 'Isi catatan', 'aria-multiline': 'true' } },
    dropCursor: { color: 'rgb(var(--accent))' },
  })
  const initialized = useRef(false)

  useLayoutEffect(() => {
    if (initialized.current) return
    initialized.current = true
    if (note.content?.length || !note.content_md.trim()) return
    let blocks: NoteBlock[]
    try {
      blocks = restoreMentionLinks(editor.tryParseMarkdownToBlocks(note.content_md)) as NoteBlock[]
    } catch {
      blocks = [{ type: 'paragraph', content: note.content_md }]
    }
    if (blocks.length) editor.replaceBlocks(editor.document, blocks)
  }, [editor, note])

  useImperativeHandle(editorRef, () => ({
    focus() {
      const first = editor.document[0]
      if (first) editor.setTextCursorPosition(first, 'start')
      editor.focus()
    },
  }), [editor])

  const items = useMemo(() => getDefaultReactSlashMenuItems(editor).filter((item) => noteSlashTitles.has(item.title)), [editor])
  const getItems = useCallback(async (query: string) => filterSuggestionItems(items, query), [items])

  const suggestionRequest = useRef(0)
  const toMentionItem = (suggestion: MentionSuggestion) => ({
    title: suggestion.label,
    subtext: `${suggestion.kind.replace('_', ' ')} · ${suggestion.sublabel}`,
    icon: <MentionIcon kind={suggestion.kind} />,
    group: suggestion.kind.replace('_', ' '),
    onItemClick: () => {
      editor.insertInlineContent([{ type: 'mention', props: { kind: suggestion.kind, id: suggestion.id, label: suggestion.label } }])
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
        editor.insertInlineContent([{ type: 'mention', props: { kind: 'note', id: created.id, label: created.title || 'Tanpa judul' } }])
        navigate(`/catatan/${created.id}`)
      },
    })
    return rows
  }, [createNote, editor, navigate, note.id])
  const getMentionItems = useCallback((query: string) => queryItems(query), [queryItems])
  const getPageItems = useCallback((query: string) => queryItems(query, true), [queryItems])

  const changed = useCallback(() => {
    if (!initialized.current) return
    onChange(() => {
      const content = editor.document
      const document = editor.prosemirrorState.doc
      return {
        content,
        content_md: markdownWithMentions(editor, content),
        content_text: document.textBetween(0, document.content.size, '\n'),
      }
    })
  }, [editor, onChange])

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
    <BlockNoteView editor={editor} theme={theme} className="note-editor-theme" data-note-editor
      slashMenu={false} onChange={changed} onKeyDownCapture={onBackspace}>
      <SuggestionMenuController triggerCharacter="/" getItems={getItems} />
      <SuggestionMenuController triggerCharacter="@" getItems={getMentionItems} />
      <SuggestionMenuController triggerCharacter="[[" getItems={getPageItems} />
    </BlockNoteView>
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
