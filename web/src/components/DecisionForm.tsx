import { RelatedNotes } from './RelatedNotes'
import { useEffect, useState } from 'react'
import type { Decision, DecisionInput } from '@/api/client'
import { useMeta, useSaveDecision } from '@/api/hooks'
import { todayISO } from '@/lib'
import { LinksEditor, PeoplePicker } from './ActivityForm'
import { Button, Dialog, ErrorText, Field, inputCls } from './ui'

const empty = (d?: Decision) => ({
  date: d?.date ?? todayISO(),
  project_id: d?.project_id != null ? String(d.project_id) : '',
  title: d?.title ?? '',
  context: d?.context ?? '',
  options: d?.options ?? '',
  decision: d?.decision ?? '',
  rationale: d?.rationale ?? '',
  consequences: d?.consequences ?? '',
  status: d?.status ?? ('accepted' as NonNullable<DecisionInput['status']>),
  person_ids: d?.people.map((p) => p.id) ?? [],
  links: d?.links.map((l) => ({ url: l.url, label: l.label ?? '' })) ?? [],
})

export const decisionStatusLabel = { proposed: 'Diusulkan', accepted: 'Diterima', superseded: 'Diganti' }

export function DecisionForm({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Decision }) {
  const meta = useMeta()
  const save = useSaveDecision()
  const [f, setF] = useState(() => empty(editing))
  useEffect(() => {
    if (open) {
      setF(empty(editing))
      save.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const text = (k: 'context' | 'options' | 'decision' | 'rationale' | 'consequences', label: string, placeholder: string) => (
    <Field label={label}>
      <textarea rows={2} className={inputCls} placeholder={placeholder} value={f[k]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  )

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const input: DecisionInput = {
      date: f.date,
      title: f.title,
      project_id: f.project_id ? Number(f.project_id) : undefined,
      context: f.context, options: f.options, decision: f.decision, rationale: f.rationale, consequences: f.consequences,
      status: f.status,
      person_ids: f.person_ids,
      links: f.links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), label: l.label || undefined })),
      source: 'web',
    }
    save.mutate({ id: editing?.id, input }, { onSuccess: onClose })
  }

  return (
    <Dialog open={open} onClose={onClose} title={editing ? 'Ubah keputusan teknis' : 'Catat keputusan teknis'} wide>
      <form onSubmit={submit} className="space-y-3.5">
        <Field label="Keputusan (judul singkat)">
          <input className={inputCls} required autoFocus value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Batasi memori container px-playground-dev" />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Tanggal">
            <input type="date" className={inputCls} required value={f.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Project">
            <select className={inputCls} value={f.project_id} onChange={(e) => set('project_id', e.target.value)}>
              <option value="">—</option>
              {meta.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className={inputCls} value={f.status} onChange={(e) => set('status', e.target.value as typeof f.status)}>
              {Object.entries(decisionStatusLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
        {text('context', 'Konteks / masalah', 'Apa yang terjadi, kenapa perlu diputuskan')}
        {text('options', 'Opsi yang dipertimbangkan', 'Opsi A · Opsi B · Opsi C')}
        {text('decision', 'Keputusan', 'Yang dipilih')}
        {text('rationale', 'Alasan', 'Kenapa opsi ini')}
        {text('consequences', 'Dampak / konsekuensi', 'Risiko, pekerjaan lanjutan, yang dikorbankan')}
        <PeoplePicker value={f.person_ids} onChange={(v) => set('person_ids', v)} />
        <LinksEditor value={f.links} onChange={(v) => set('links', v)} />
        {open && editing && <RelatedNotes kind="decision" id={editing.id} onOpen={onClose} />}
        <ErrorText error={save.error} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose}>Batal</Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>Simpan</Button>
        </div>
      </form>
    </Dialog>
  )
}
