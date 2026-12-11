import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { filterSuggestionItems, type PartialBlock } from '@blocknote/core'
import { BlockNoteView } from '@blocknote/mantine'
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import type { Note } from './hooks'
import type { NoteChanges } from './noteSave'
import { noteEditorId, noteSlashTitles } from './noteEditorId'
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

function NoteEditor({ note, onChange, onReturnToTitle, editorRef }: Props) {
  const theme = useEditorTheme()
  const editor = useCreateBlockNote({
    dictionary: noteEditorId,
    initialContent: note.content?.length ? note.content as PartialBlock[] : undefined,
    domAttributes: { editor: { 'aria-label': 'Isi catatan', 'aria-multiline': 'true' } },
    dropCursor: { color: 'rgb(var(--accent))' },
  })
  const initialized = useRef(false)

  useLayoutEffect(() => {
    if (initialized.current) return
    initialized.current = true
    if (note.content?.length || !note.content_md.trim()) return
    let blocks: PartialBlock[]
    try {
      blocks = editor.tryParseMarkdownToBlocks(note.content_md)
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

  const changed = useCallback(() => {
    if (!initialized.current) return
    onChange(() => {
      const content = editor.document
      const document = editor.prosemirrorState.doc
      return {
        content,
        content_md: editor.blocksToMarkdownLossy(content),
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
    </BlockNoteView>
  )
}

export default memo(NoteEditor)
