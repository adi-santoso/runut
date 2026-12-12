import { RelatedNotes } from './RelatedNotes'
import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ProgressEditor } from './ProgressEditor'
import type { Activity, ActivityInput } from '@/api/client'
import { useMeta, useSaveActivity } from '@/api/hooks'
import { todayISO } from '@/lib'
import { Button, Dialog, ErrorText, Field, inputCls, statusLabel } from './ui'

type Form = {
  date: string
  start_time: string
  end_time: string
  duration_min: string
  project_id: string
  category_id: string
  title: string
  notes: string
  status: NonNullable<ActivityInput['status']>
  priority: string
  deadline: string
  end_date: string
  links: { url: string; label: string }[]
  person_ids: number[]
}

function toForm(src?: Partial<ActivityInput> | Activity): Form {
  const a = (src ?? {}) as Partial<Activity> & Partial<ActivityInput>
  return {
    date: a.date ?? todayISO(),
    start_time: a.start_time ?? '',
    end_time: a.end_time ?? '',
    duration_min: a.duration_min != null ? String(a.duration_min) : '',
    project_id: a.project_id != null ? String(a.project_id) : '',
    category_id: a.category_id != null ? String(a.category_id) : '',
    title: a.title ?? '',
    notes: a.notes ?? '',
    status: a.status ?? 'done',
    priority: a.priority ?? '',
    deadline: a.deadline ?? '',
    end_date: a.end_date ?? '',
    links: (a.links ?? []).map((l) => ({ url: l.url, label: l.label ?? '' })),
    person_ids: a.people?.map((p) => p.id) ?? a.person_ids ?? [],
  }
}

export function ActivityForm({
  open,
  onClose,
  initial,
  editing,
}: {
  open: boolean
  onClose: () => void
  initial?: Partial<ActivityInput>
  editing?: Activity
}) {
  const meta = useMeta()
  const save = useSaveActivity()
  const [f, setF] = useState<Form>(() => toForm(editing ?? initial))
  useEffect(() => {
    if (open) {
      setF(toForm(editing ?? initial))
      save.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initial])
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  const cats = meta.data?.categories ?? []
  const categoryId = f.category_id || String(cats.find((c) => c.name === 'Lainnya')?.id ?? '')

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const input: ActivityInput = {
      date: f.date,
      title: f.title,
      category_id: Number(categoryId),
      status: f.status,
      notes: f.notes || undefined,
      project_id: f.project_id ? Number(f.project_id) : undefined,
      start_time: f.start_time || undefined,
      end_time: f.end_time || undefined,
      duration_min: f.duration_min ? Number(f.duration_min) : undefined,
      priority: (f.priority || undefined) as ActivityInput['priority'],
      deadline: f.status !== 'done' && f.deadline ? f.deadline : undefined,
      end_date: f.end_date && f.end_date > f.date ? f.end_date : undefined,
      links: f.links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), label: l.label || undefined })),
      person_ids: f.person_ids,
      source: 'web',
    }
    save.mutate({ id: editing?.id, input }, { onSuccess: onClose })
  }

  return (
    <Dialog open={open} onClose={onClose} title={editing ? 'Ubah kegiatan' : 'Catat kegiatan'} wide>
      <form onSubmit={submit} className="space-y-3.5">
        <Field label="Kegiatan">
          <input className={inputCls} required value={f.title} onChange={(e) => set('title', e.target.value)} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.3fr_1.3fr_1fr_1fr_1fr]">
          <Field label="Tanggal">
            <input type="date" className={inputCls} required value={f.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Sampai tanggal" hint="bila beberapa hari">
            <input type="date" className={inputCls} min={f.date} value={f.end_date} onChange={(e) => set('end_date', e.target.value)} />
          </Field>
          <Field label="Mulai">
            <input type="time" className={inputCls} value={f.start_time} onChange={(e) => set('start_time', e.target.value)} />
          </Field>
          <Field label="Selesai">
            <input type="time" className={inputCls} value={f.end_time} onChange={(e) => set('end_time', e.target.value)} />
          </Field>
          <Field label="Durasi (menit)" hint={f.start_time && f.end_time ? 'dihitung dari jam bila kosong' : undefined}>
            <input type="number" min={0} className={inputCls} value={f.duration_min} onChange={(e) => set('duration_min', e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Project">
            <select className={inputCls} value={f.project_id} onChange={(e) => set('project_id', e.target.value)}>
              <option value="">—</option>
              {meta.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Kategori">
            <select className={inputCls} value={categoryId} onChange={(e) => set('category_id', e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => set('status', e.target.value as Form['status'])}>
              {Object.entries(statusLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
        {f.status !== 'done' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prioritas">
              <select className={inputCls} value={f.priority} onChange={(e) => set('priority', e.target.value)}>
                <option value="">—</option>
                <option value="tinggi">Tinggi</option>
                <option value="sedang">Sedang</option>
                <option value="rendah">Rendah</option>
              </select>
            </Field>
            <Field label="Deadline">
              <input type="date" className={inputCls} value={f.deadline} onChange={(e) => set('deadline', e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Catatan">
          <textarea rows={3} className={inputCls} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        {editing && <ProgressEditor activity={editing} onUpdated={(a) => f.status === 'todo' && set('status', a.status)} />}
        <PeoplePicker value={f.person_ids} onChange={(v) => set('person_ids', v)} />
        <LinksEditor value={f.links} onChange={(v) => set('links', v)} />
        {open && editing && <RelatedNotes kind="activity" id={editing.id} onOpen={onClose} />}
        <ErrorText error={save.error} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose}>Batal</Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>Simpan</Button>
        </div>
      </form>
    </Dialog>
  )
}

export function PeoplePicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const meta = useMeta()
  const people = meta.data?.people ?? []
  if (!people.length) return null
  return (
    <Field label="Orang yang terlibat">
      <div className="flex flex-wrap gap-1.5">
        {people.map((p) => {
          const on = value.includes(p.id)
          return (
            <button
              type="button"
              key={p.id}
              onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}
              className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted hover:text-ink'}`}
            >
              {p.name}
            </button>
          )
        })}
      </div>
    </Field>
  )
}

export function LinksEditor({
  value,
  onChange,
}: {
  value: { url: string; label: string }[]
  onChange: (v: { url: string; label: string }[]) => void
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-medium text-muted">Link</span>
        <button type="button" onClick={() => onChange([...value, { url: '', label: '' }])} className="flex items-center gap-1 text-xs font-medium text-accent">
          <Plus className="h-3.5 w-3.5" /> Tambah link
        </button>
      </div>
      <div className="space-y-2">
        {value.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input className={`${inputCls} flex-[2]`} placeholder="https://…" value={l.url} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <input className={`${inputCls} flex-1`} placeholder="label" value={l.label} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-faint hover:text-bad" aria-label="Hapus link">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
