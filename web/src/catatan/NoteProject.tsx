import { useState } from 'react'
import { BriefcaseBusiness, ChevronDown } from 'lucide-react'
import { useMeta } from '@/api/hooks'
import { Button, Dialog, inputCls } from '@/components/ui'
import type { NoteSummary } from './hooks'

export function notesForProject(notes: NoteSummary[], projectId: number | null) {
  if (projectId === null) return notes
  const parents = new Map(notes.map(({ id, parent_id }) => [id, parent_id]))
  const visible = new Set<number>()
  for (const note of notes) {
    if (note.project_id !== projectId) continue
    let id: number | null = note.id
    while (id !== null && !visible.has(id)) {
      visible.add(id)
      id = parents.get(id) ?? null
    }
  }
  return notes.filter(({ id }) => visible.has(id))
}

export function NoteProject({ value, onChange, disabled = false }: { value: number | null; onChange: (project: number | null) => void; disabled?: boolean }) {
  const meta = useMeta()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const projects = meta.data?.projects ?? []
  const name = value === null ? 'Tambah project' : (projects.find(({ id }) => id === value)?.name ?? 'Project')
  const matches = projects.filter((project) => project.name.toLocaleLowerCase('id').includes(filter.trim().toLocaleLowerCase('id')))
  const choose = (project: number | null) => {
    onChange(project)
    setOpen(false)
  }
  return (
    <>
      <Button variant="ghost" disabled={disabled} className="gap-2 rounded-full border border-line px-2.5 py-1 text-xs"
        aria-label={'Project catatan · ' + name} aria-haspopup="dialog" onClick={() => { setFilter(''); setOpen(true) }}>
        <BriefcaseBusiness className="size-3.5" />
        {name}
        <ChevronDown className="size-3 text-faint" />
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Project catatan">
        <input className={inputCls} aria-label="Cari project" placeholder="Cari project…" value={filter}
          onChange={(event) => setFilter(event.target.value)} />
        <div className="mt-3 max-h-64 space-y-1 overflow-auto">
          {value !== null && !filter.trim() && <Button variant="ghost" className="w-full justify-start"
            onClick={() => choose(null)}>Lepas project</Button>}
          {matches.map(({ id, name }) => (
            <Button variant="ghost" className={'w-full justify-start ' + (id === value ? 'bg-accent/10 text-accent' : '')}
              key={id} onClick={() => choose(id)}>{name}</Button>
          ))}
          {!matches.length && <p className="px-2 py-3 text-sm text-muted">Project tidak ditemukan.</p>}
        </div>
      </Dialog>
    </>
  )
}
