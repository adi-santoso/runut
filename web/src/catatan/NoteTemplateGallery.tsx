import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Search, Sparkles } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '@/api/client'
import { Button, Dialog, ErrorText, inputCls } from '@/components/ui'
import { noteKey, noteTreeKey, type NoteSummary } from './hooks'

type Template = Schemas['NoteSummary']

export function useNoteTemplates() {
  return useQuery({
    queryKey: ['notes', 'templates'],
    queryFn: ({ signal }) => unwrap(api.GET('/notes/templates', { signal })),
    staleTime: 60_000,
  })
}

export function NoteTemplateGallery({ open, parentId, onClose, onCreated }: {
  open: boolean; parentId?: number; onClose: () => void; onCreated: (id: number) => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useNoteTemplates()
  const client = useQueryClient()
  const create = useMutation({
    mutationFn: (template_id: number) => unwrap(api.POST('/notes', { body: { template_id, parent_id: parentId, source: 'web' } })),
    onSuccess: (note) => {
      const { id, parent_id, position, title, icon, project_id, updated_at, has_children, snippet, is_template, is_builtin,
        pinned_at, pinned_position, opened_at } = note
      client.setQueryData<NoteSummary[]>(noteTreeKey, (items) => items && [...items, {
        id, parent_id, position, title, icon, project_id, updated_at, has_children, snippet,
        is_template, is_builtin, pinned_at, pinned_position, opened_at,
      }])
      client.setQueryData(noteKey(note.id), note)
      void client.invalidateQueries({ queryKey: noteTreeKey })
      onClose()
      onCreated(note.id)
    },
  })
  const templates = list.data ?? []
  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('id')
    return term ? templates.filter((item) => `${item.title} ${item.snippet}`.toLocaleLowerCase('id').includes(term)) : templates
  }, [templates, query])

  useEffect(() => {
    if (!open) { setQuery(''); setActive(0); create.reset(); return }
    requestAnimationFrame(() => input.current?.focus())
  }, [open])
  useEffect(() => {
    if (!open || !matches[active]) return
    document.getElementById(`template-option-${matches[active].id}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, matches, open])

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!matches.length) return
      event.preventDefault()
      setActive((index) => (index + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length)
    } else if (event.key === 'Enter' && matches[active]) {
      event.preventDefault()
      create.mutate(matches[active].id)
    }
  }

  return <Dialog open={open} onClose={onClose} title="Buat dari template" wide>
    <div className="relative mb-3">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
      <input ref={input} className={`${inputCls} pl-9`} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0) }}
        onKeyDown={onKeyDown} placeholder="Cari template…" aria-label="Cari template" aria-controls="template-options"
        aria-activedescendant={matches[active] ? `template-option-${matches[active].id}` : undefined} />
    </div>
    {list.isPending ? <div aria-busy="true" className="grid gap-2 sm:grid-cols-2">{[1, 2, 3, 4].map((item) => <div className="h-28 animate-pulse rounded-xl bg-sunken" key={item} />)}</div> :
      <div id="template-options" role="listbox" aria-label="Template catatan" className="grid max-h-[58vh] gap-2 overflow-y-auto sm:grid-cols-2">
        {matches.map((template, index) => <TemplateCard key={template.id} template={template} active={index === active}
          onFocus={() => setActive(index)} onChoose={() => create.mutate(template.id)} />)}
        {!matches.length && <p className="col-span-full rounded-xl bg-sunken p-5 text-center text-sm text-muted">Template tidak ditemukan.</p>}
      </div>}
    <div className="mt-3 flex items-center justify-between text-xs text-faint"><span><kbd>↑</kbd> <kbd>↓</kbd> pilih · <kbd>Enter</kbd> buat</span>
      <Button variant="ghost" onClick={onClose}>Tutup</Button></div>
    <ErrorText error={list.error || create.error} />
  </Dialog>
}

function TemplateCard({ template, active, onChoose, onFocus }: { template: Template; active: boolean; onChoose: () => void; onFocus: () => void }) {
  return <button id={`template-option-${template.id}`} type="button" role="option" aria-selected={active} onFocus={onFocus} onClick={onChoose}
    className={`group flex min-h-28 min-w-0 flex-col rounded-xl border p-3 text-left transition-[border-color,background-color,transform] duration-(--dur-fast) hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${active ? 'border-accent/60 bg-accent/5' : 'border-line bg-surface hover:bg-sunken/50'}`}>
    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">{template.icon || <FileText className="size-4" />}</span>
      <span title={template.title} className="truncate">{template.title}</span>{template.is_template && <Sparkles className="ml-auto size-3.5 shrink-0 text-accent" aria-hidden />}</span>
    <span className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted">{template.snippet || 'Template kosong'}</span>
  </button>
}
