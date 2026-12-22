import { useEffect, useRef, useState } from 'react'
import { createReactStyleSpec, useBlockNoteEditor, useComponentsContext, useEditorState } from '@blocknote/react'
import { Check, Copy, CopyCheck, TriangleAlert } from 'lucide-react'
import type { noteMentionSchema } from './NoteMention'

function CopyableText({ contentRef }: { contentRef: (element: HTMLElement | null) => void }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<number>(undefined)
  const text = useRef<HTMLElement | null>(null)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setStatus('idle'), 1800)
  }

  const label = status === 'failed' ? 'Gagal menyalin' : status === 'copied' ? 'Tersalin' : 'Salin teks'
  const Icon = status === 'failed' ? TriangleAlert : status === 'copied' ? Check : Copy
  return <span className="note-copyable">
    <span ref={element => {
      text.current = element
      contentRef(element)
    }} />
    <button type="button" contentEditable={false} aria-label={label} title={label} data-status={status}
      onMouseDown={event => event.preventDefault()}
      onClick={event => {
        event.preventDefault()
        event.stopPropagation()
        if (text.current) void copy(text.current.textContent)
      }}>
      <Icon className="size-3.5" />
    </button>
  </span>
}

export const copyableStyle = createReactStyleSpec(
  { type: 'copyable', propSchema: 'boolean' },
  { render: CopyableText },
)

export function CopyableStyleButton() {
  const editor = useBlockNoteEditor<typeof noteMentionSchema.blockSchema, typeof noteMentionSchema.inlineContentSchema, typeof noteMentionSchema.styleSchema>()
  const Components = useComponentsContext()!
  const active = useEditorState({
    editor,
    selector: ({ editor }) => {
      const { selection } = editor.prosemirrorState
      if (!editor.isEditable || selection.empty || !selection.$from.sameParent(selection.$to)
        || selection.$from.parent.type.spec.code || !editor.getSelectedText()) return null
      return 'copyable' in editor.getActiveStyles()
    },
  })
  if (active === null) return null
  return <Components.FormattingToolbar.Button
    className="bn-button" label="Teks salin" mainTooltip="Teks salin"
    icon={<CopyCheck />} isSelected={active}
    onClick={() => {
      editor.focus()
      editor.toggleStyles({ copyable: true })
    }}
  />
}
