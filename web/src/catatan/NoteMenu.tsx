import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ArrowLeftRight, Clipboard, Download, FolderInput, History, Link2, MoreHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { Button, Dialog, ErrorText, inputCls } from '@/components/ui'
import { noteTitle, subtreeIds, useNoteActions, type NoteSummary } from './hooks'

type Props = {
  id: number
  title: string
  tree: NoteSummary[]
  markdown: () => string
  onDelete: () => void
  onMessage: (message: string) => void
  isTemplate?: boolean
  isBuiltin?: boolean
  onHistory: () => void
  fullWidth: boolean
  onToggleWidth: () => void
}

function downloadMarkdown(title: string, markdown: string) {
  const base = title.trim().replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/gu, '-').replace(/^[.\s]+|[.\s]+$/gu, '').slice(0, 120)
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = (base || 'catatan') + '.md'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function NoteMenu({ id, title, tree, markdown, onDelete, onMessage, isTemplate = false, isBuiltin = false, onHistory, fullWidth, onToggleWidth }: Props) {
  const [moving, setMoving] = useState(false)
  const [filter, setFilter] = useState('')
  const { move } = useNoteActions()
  const { create } = useNoteActions()
  const client = useQueryClient()
  const navigate = useNavigate()
  const menu = useRef<HTMLDetailsElement>(null)
  const parent = tree.find((item) => item.id === id)?.parent_id ?? null
  const allowed = useMemo(() => {
    const branch = subtreeIds(tree, id)
    return tree.filter((item) => !branch.has(item.id))
  }, [id, tree])
  const matches = allowed.filter((item) => noteTitle(item).toLocaleLowerCase('id')
    .includes(filter.trim().toLocaleLowerCase('id')))
  const actions = 'w-full justify-start px-2.5 text-left'

  function close() {
    if (menu.current?.open) menu.current.open = false
  }

  async function copy(value: string) {
    close()
    try {
      await navigator.clipboard.writeText(value)
      onMessage('Tersalin')
    } catch {
      onMessage('Gagal menyalin. Coba lagi.')
    }
  }

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || !event.metaKey && !event.ctrlKey || event.altKey ||
        !event.shiftKey || event.code !== 'Period' || document.querySelector('dialog[open]')) return
    event.preventDefault()
    void copy(new URL('/catatan/' + id, window.location.origin).href)
  })

  useEffect(() => {
    function outside(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', shortcut)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])

  function openMove() {
    close()
    move.reset()
    setFilter('')
    setMoving(true)
  }

  async function moveTo(parent_id: number | null) {
    try {
      await move.mutateAsync({ id, body: { parent_id } })
      setMoving(false)
      onMessage('Catatan dipindahkan')
    } catch {
      // Dialog tetap terbuka agar pengguna bisa mencoba lagi.
    }
  }

  async function makeTemplate() {
    close()
    try {
      await unwrap(api.POST('/notes/{id}/template', { params: { path: { id } } }))
      await client.invalidateQueries({ queryKey: ['notes', 'templates'] })
      onMessage('Template dibuat. Kelola di bagian Template pada panel.')
    } catch (error) { onMessage(error instanceof Error ? error.message : 'Gagal membuat template.') }
  }

  async function useTemplate() {
    close()
    try {
      const note = await create.mutateAsync({ template_id: id, parent_id: parent ?? undefined, source: 'web' })
      navigate('/catatan/' + note.id, { state: { focusNoteTitle: true } })
    } catch (error) { onMessage(error instanceof Error ? error.message : 'Gagal membuat catatan dari template.') }
  }

  return (
    <>
      <details ref={menu} className="relative shrink-0" onKeyDown={(event) => {
        if (event.key === 'Escape' && menu.current?.open) {
          event.preventDefault()
          close()
          menu.current.querySelector('summary')?.focus()
        }
      }}>
        <summary className="list-none cursor-pointer rounded-lg p-2 text-faint hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="Menu halaman" title="Menu halaman">
          <MoreHorizontal className="h-4 w-4" />
        </summary>
        <div className="note-popover card absolute top-full right-0 z-20 mt-2 min-w-56 bg-surface p-1">
          <Button variant="ghost" className={actions} role="switch" aria-checked={fullWidth} onClick={onToggleWidth}>
            <ArrowLeftRight className="size-4" />Lebar penuh
            <span aria-hidden="true" className={`ml-auto flex h-4 w-7 items-center rounded-full p-0.5 ${fullWidth ? 'bg-accent' : 'bg-faint'}`}>
              <span className={`size-3 rounded-full bg-surface transition-transform ${fullWidth ? 'translate-x-3' : ''}`} />
            </span>
          </Button>
          <hr className="mx-2 my-1 border-line" />
          <Button variant="ghost" className={actions} onClick={() => { close(); onHistory() }}>
            <History className="h-4 w-4" />Riwayat versi
          </Button>
          <Button variant="ghost" className={actions} title="Salin tautan (⌘⇧.)"
            onClick={() => void copy(new URL('/catatan/' + id, window.location.origin).href)}>
            <Link2 className="h-4 w-4" />Salin tautan <kbd className="ml-auto text-xs text-faint">⌘⇧.</kbd>
          </Button>
          <Button variant="ghost" className={actions} onClick={() => void copy(markdown())}>
            <Clipboard className="h-4 w-4" />Salin sebagai Markdown
          </Button>
          <Button variant="ghost" className={actions} onClick={() => {
            downloadMarkdown(title, markdown())
            close()
          }}>
            <Download className="h-4 w-4" />Unduh .md
          </Button>
          {!isTemplate && <Button variant="ghost" className={actions} onClick={openMove}>
            <FolderInput className="h-4 w-4" />Pindahkan ke…
          </Button>}
          {isTemplate ? <Button variant="ghost" className={actions} onClick={() => void useTemplate()} disabled={create.isPending}>
            <Sparkles className="h-4 w-4" />Gunakan template
          </Button> : <Button variant="ghost" className={actions} onClick={() => void makeTemplate()}>
            <Sparkles className="h-4 w-4" />Jadikan template
          </Button>}
          {!(isTemplate && isBuiltin) && <Button variant="ghost" className={actions + ' text-bad'} onClick={() => { close(); onDelete() }}>
            <Trash2 className="h-4 w-4" />Hapus
          </Button>}
        </div>
      </details>
      <Dialog open={moving} onClose={() => { if (!move.isPending) setMoving(false) }} title="Pindahkan catatan">
        <input className={inputCls} value={filter} onChange={(event) => setFilter(event.target.value)}
          placeholder="Cari halaman tujuan…" aria-label="Cari halaman tujuan" />
        <div className="mt-3 max-h-[45vh] space-y-1 overflow-y-auto">
          {!filter.trim() && <Button variant="ghost" className={actions} disabled={parent === null || move.isPending}
            onClick={() => void moveTo(null)}>Catatan (akar)</Button>}
          {matches.map((item) => (
            <Button variant="ghost" className={actions} disabled={item.id === parent || move.isPending} key={item.id}
              onClick={() => void moveTo(item.id)}>
              <span aria-hidden>{item.icon || '📄'}</span><span className="truncate">{noteTitle(item)}</span>
            </Button>
          ))}
          {filter.trim() && !matches.length && <p className="px-2 py-3 text-sm text-muted">Halaman tidak ditemukan.</p>}
        </div>
        <ErrorText error={move.error} />
      </Dialog>
    </>
  )
}
