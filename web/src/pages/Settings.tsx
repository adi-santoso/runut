import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Archive, Pencil, Plus, X } from 'lucide-react'
import { api, unwrap, type Category, type Person, type Project, type Sprint } from '@/api/client'
import { useApiMutation, useSprints } from '@/api/hooks'
import { Dot } from '@/components/badges'
import { Segmented } from '@/components/Segmented'
import { Button, Dialog, ErrorText, Field, inputCls } from '@/components/ui'
import { formatRange } from '@/lib'
import { useParam } from '@/period'

const tabs = [
  { key: 'sprint', label: 'Sprint' },
  { key: 'project', label: 'Project & repo' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'orang', label: 'Orang' },
  { key: 'pengingat', label: 'Pengingat' },
] as const

export function Settings() {
  const [tab, setTab] = useParam('tab')
  const cur = tab ?? 'sprint'
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Pengaturan</h1>
        <p className="text-sm text-muted">Master data yang dipakai di semua catatan dan laporan.</p>
      </header>
      <Segmented
        variant="underline"
        className="flex gap-1 overflow-x-auto border-b border-line"
        indicatorClassName="bg-accent"
        items={tabs.map((t) => ({ value: t.key, label: t.label }))}
        value={cur}
        onChange={(k) => setTab(k === 'sprint' ? null : k)}
        itemClassName={(on) => `shrink-0 px-3 py-2 text-sm ${on ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`}
      />
      <div key={cur} className="animate-enter">
        {cur === 'sprint' && <SprintTab />}
        {cur === 'project' && <ProjectTab />}
        {cur === 'kategori' && <CategoryTab />}
        {cur === 'orang' && <PeopleTab />}
        {cur === 'pengingat' && <ReminderTab />}
      </div>
    </div>
  )
}

function Row({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <li className={`flex flex-wrap items-center gap-3 px-5 py-3 text-sm ${muted ? 'opacity-60' : ''}`}>{children}</li>
}

function EditBtn({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-md p-1.5 text-faint hover:bg-sunken hover:text-ink" aria-label="Ubah" title="Ubah">
      <Pencil className="h-3.5 w-3.5" />
    </button>
  )
}

/** Form dialog generik: `init` mengisi nilai awal setiap kali dialog dibuka. */
function useForm<T>(open: boolean, init: () => T) {
  const [v, setV] = useState<T>(init)
  useEffect(() => {
    if (open) setV(init())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const set = <K extends keyof T>(k: K) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }))
  return [v, set] as const
}

// ---------- sprint ----------

function SprintTab() {
  const sprints = useSprints()
  const [editing, setEditing] = useState<Sprint | null>(null)
  const list = [...(sprints.data ?? [])].reverse()
  return (
    <>
      <p className="text-sm text-muted">
        Sprint baru dibuat otomatis tiap 2 minggu. Ubah tanggal untuk libur atau sprint yang dipercepat/diperpanjang — sprint sesudahnya ikut bergeser.
        Akhir pekan sesudah sprint ikut dihitung ke sprint itu.
      </p>
      <ul className="card divide-y divide-line">
        {list.map((s) => (
          <Row key={s.id}>
            <div className="min-w-0 flex-1">
              <div className="font-medium">
                {s.name}
                {s.is_current && <span className="ml-2 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent">berjalan</span>}
              </div>
              <div className="text-xs text-muted">{formatRange(s.start_date, s.end_date)}{s.goal && ` · ${s.goal}`}</div>
            </div>
            <span className="text-xs text-faint">#{s.number}</span>
            <EditBtn onClick={() => setEditing(s)} />
          </Row>
        ))}
      </ul>
      <SprintDialog sprint={editing} onClose={() => setEditing(null)} />
    </>
  )
}

function SprintDialog({ sprint, onClose }: { sprint: Sprint | null; onClose: () => void }) {
  const [v, set] = useForm(!!sprint, () => ({
    name: sprint?.name ?? '', start_date: sprint?.start_date ?? '', end_date: sprint?.end_date ?? '', goal: sprint?.goal ?? '', shift: true,
  }))
  const save = useApiMutation(() =>
    unwrap(api.PATCH('/sprints/{id}', {
      params: { path: { id: sprint!.id } },
      body: { name: v.name.trim(), start_date: v.start_date, end_date: v.end_date, goal: v.goal, shift_following: v.shift },
    })),
  )
  const moved = sprint && v.end_date !== sprint.end_date
  return (
    <Dialog open={!!sprint} onClose={onClose} title={`Ubah ${sprint?.name ?? 'sprint'}`}>
      <div className="space-y-3">
        <Field label="Nama"><input className={inputCls} value={v.name} onChange={set('name')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mulai"><input type="date" className={inputCls} value={v.start_date} onChange={set('start_date')} /></Field>
          <Field label="Selesai (hari kerja terakhir)"><input type="date" className={inputCls} value={v.end_date} onChange={set('end_date')} /></Field>
        </div>
        <Field label="Goal / catatan"><textarea className={inputCls} rows={2} value={v.goal} onChange={set('goal')} /></Field>
        <label className={`flex items-center gap-2 text-sm ${moved ? '' : 'text-faint'}`}>
          <input type="checkbox" checked={v.shift} onChange={set('shift')} disabled={!moved} />
          Geser sprint sesudahnya sebanyak perubahan tanggal selesai
        </label>
        <ErrorText error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button variant="primary" disabled={!v.name.trim() || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Simpan</Button>
        </div>
      </div>
    </Dialog>
  )
}

// ---------- project ----------

function ProjectTab() {
  const projects = useQuery({ queryKey: ['projects', 'all'], queryFn: () => unwrap(api.GET('/projects', { params: { query: { include_archived: true } } })) })
  const [editing, setEditing] = useState<Project | 'new' | null>(null)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          PR dari GitHub masuk ke project lewat pola repo: persis (<code>konnco/raycare</code>) atau awalan (<code>konnco/wawawa*</code>). Pola terpanjang menang.
        </p>
        <Button variant="primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Project</Button>
      </div>
      <ul className="card divide-y divide-line">
        {projects.data?.map((p) => (
          <Row key={p.id} muted={p.archived}>
            <Dot color={p.color} className="h-2.5 w-2.5" />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{p.name}{p.archived && <span className="ml-2 text-xs font-normal text-faint">diarsipkan</span>}</div>
              <div className="truncate font-mono text-[11px] text-faint">{p.repos.map((r) => r.pattern).join('  ') || 'belum ada repo'}</div>
            </div>
            <EditBtn onClick={() => setEditing(p)} />
          </Row>
        ))}
      </ul>
      <ProjectDialog project={editing} onClose={() => setEditing(null)} />
    </>
  )
}

function ProjectDialog({ project, onClose }: { project: Project | 'new' | null; onClose: () => void }) {
  const p = project && project !== 'new' ? project : null
  const [v, set] = useForm(!!project, () => ({ name: p?.name ?? '', color: p?.color ?? '#036b92', archived: p?.archived ?? false }))
  const [pattern, setPattern] = useState('')
  const [repos, setRepos] = useState(p?.repos ?? [])
  useEffect(() => {
    setRepos(p?.repos ?? [])
    setPattern('')
  }, [p])
  const save = useApiMutation(() =>
    p
      ? unwrap(api.PATCH('/projects/{id}', { params: { path: { id: p.id } }, body: { name: v.name.trim(), color: v.color, archived: v.archived } }))
      : unwrap(api.POST('/projects', { body: { name: v.name.trim(), color: v.color } })),
  )
  const addRepo = useApiMutation((pat: string) =>
    unwrap(api.POST('/projects/{id}/repos', { params: { path: { id: p!.id } }, body: { pattern: pat } })),
  )
  const delRepo = useApiMutation((repoId: number) =>
    unwrap(api.DELETE('/projects/{id}/repos/{repoId}', { params: { path: { id: p!.id, repoId } } })),
  )
  return (
    <Dialog open={!!project} onClose={onClose} title={p ? `Ubah ${p.name}` : 'Project baru'}>
      <div className="space-y-3">
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field label="Nama"><input className={inputCls} value={v.name} onChange={set('name')} /></Field>
          <Field label="Warna"><input type="color" className="h-[38px] w-full cursor-pointer rounded-lg border border-line bg-surface p-1" value={v.color} onChange={set('color')} /></Field>
        </div>
        {p && (
          <>
            <Field label="Repo GitHub">
              <div className="flex flex-wrap gap-1.5">
                {repos.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 font-mono text-xs">
                    {r.pattern}
                    <button onClick={() => delRepo.mutate(r.id, { onSuccess: () => setRepos((x) => x.filter((y) => y.id !== r.id)) })}
                      className="text-faint hover:text-bad" aria-label={`Hapus ${r.pattern}`}><X className="h-3 w-3" /></button>
                  </span>
                ))}
                {repos.length === 0 && <span className="text-xs text-faint">Belum ada.</span>}
              </div>
            </Field>
            <div className="flex gap-2">
              <input className={`${inputCls} font-mono`} placeholder="konnco/nama-repo atau konnco/awalan*" value={pattern} onChange={(e) => setPattern(e.target.value)} />
              <Button disabled={!pattern.trim() || addRepo.isPending}
                onClick={() => addRepo.mutate(pattern.trim(), { onSuccess: (r) => { setRepos((x) => [...x, r]); setPattern('') } })}>
                Tambah
              </Button>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={v.archived} onChange={set('archived')} />
              <Archive className="h-4 w-4 text-faint" /> Arsipkan (tidak muncul di pilihan, data tetap ada)
            </label>
          </>
        )}
        <ErrorText error={save.error || addRepo.error || delRepo.error} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Tutup</Button>
          <Button variant="primary" disabled={!v.name.trim() || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Simpan</Button>
        </div>
      </div>
    </Dialog>
  )
}

// ---------- kategori ----------

function CategoryTab() {
  const cats = useQuery({ queryKey: ['categories', 'all'], queryFn: () => unwrap(api.GET('/categories', { params: { query: { include_archived: true } } })) })
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  return (
    <>
      <div className="flex justify-end"><Button variant="primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Kategori</Button></div>
      <ul className="card divide-y divide-line">
        {cats.data?.map((c) => (
          <Row key={c.id} muted={c.archived}>
            <Dot color={c.color} className="h-2.5 w-2.5" />
            <span className="flex-1 font-medium">
              {c.name}
              {c.is_system && <span className="ml-2 text-xs font-normal text-faint">sistem</span>}
              {c.archived && <span className="ml-2 text-xs font-normal text-faint">diarsipkan</span>}
            </span>
            <span className="text-xs text-faint">urutan {c.sort_order}</span>
            <EditBtn onClick={() => setEditing(c)} />
          </Row>
        ))}
      </ul>
      <CategoryDialog cat={editing} onClose={() => setEditing(null)} />
    </>
  )
}

function CategoryDialog({ cat, onClose }: { cat: Category | 'new' | null; onClose: () => void }) {
  const c = cat && cat !== 'new' ? cat : null
  const [v, set] = useForm(!!cat, () => ({
    name: c?.name ?? '', color: c?.color ?? '#8b8fa3', sort_order: String(c?.sort_order ?? 100), archived: c?.archived ?? false,
  }))
  const save = useApiMutation(() => {
    const body = { name: v.name.trim(), color: v.color, sort_order: Number(v.sort_order) || 0 }
    return c
      ? unwrap(api.PATCH('/categories/{id}', { params: { path: { id: c.id } }, body: { ...body, archived: v.archived } }))
      : unwrap(api.POST('/categories', { body }))
  })
  return (
    <Dialog open={!!cat} onClose={onClose} title={c ? `Ubah ${c.name}` : 'Kategori baru'}>
      <div className="space-y-3">
        <div className="grid grid-cols-[1fr_5rem_6rem] gap-3">
          <Field label="Nama"><input className={inputCls} value={v.name} onChange={set('name')} disabled={c?.is_system} /></Field>
          <Field label="Warna"><input type="color" className="h-[38px] w-full cursor-pointer rounded-lg border border-line bg-surface p-1" value={v.color} onChange={set('color')} /></Field>
          <Field label="Urutan"><input type="number" className={inputCls} value={v.sort_order} onChange={set('sort_order')} /></Field>
        </div>
        {c && !c.is_system && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={v.archived} onChange={set('archived')} /> Arsipkan
          </label>
        )}
        {c?.is_system && <p className="text-xs text-faint">Kategori sistem (dipakai sync PR) — nama tidak bisa diubah.</p>}
        <ErrorText error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button variant="primary" disabled={!v.name.trim() || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Simpan</Button>
        </div>
      </div>
    </Dialog>
  )
}

// ---------- orang ----------

function PeopleTab() {
  const people = useQuery({ queryKey: ['people', 'all'], queryFn: () => unwrap(api.GET('/people', { params: { query: { include_inactive: true } } })) })
  const [editing, setEditing] = useState<Person | 'new' | null>(null)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Author PR ditambahkan otomatis saat sync — lengkapi nama aslinya supaya laporan lebih enak dibaca.</p>
        <Button variant="primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Orang</Button>
      </div>
      <ul className="card divide-y divide-line">
        {people.data?.map((p) => (
          <Row key={p.id} muted={!p.active}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sunken text-xs font-semibold uppercase text-muted">{p.name.slice(0, 2)}</span>
            <div className="min-w-0 flex-1">
              <div className="font-medium">{p.name}{!p.active && <span className="ml-2 text-xs font-normal text-faint">tidak aktif</span>}</div>
              <div className="text-xs text-muted">{[p.github_login && `@${p.github_login}`, p.role].filter(Boolean).join(' · ') || '—'}</div>
            </div>
            <EditBtn onClick={() => setEditing(p)} />
          </Row>
        ))}
      </ul>
      <PersonDialog person={editing} onClose={() => setEditing(null)} />
    </>
  )
}

function PersonDialog({ person, onClose }: { person: Person | 'new' | null; onClose: () => void }) {
  const p = person && person !== 'new' ? person : null
  const [v, set] = useForm(!!person, () => ({
    name: p?.name ?? '', github_login: p?.github_login ?? '', role: p?.role ?? '', notes: p?.notes ?? '', active: p?.active ?? true,
  }))
  const save = useApiMutation(() => {
    const body = { name: v.name.trim(), github_login: v.github_login.trim(), role: v.role.trim(), notes: v.notes }
    return p
      ? unwrap(api.PATCH('/people/{id}', { params: { path: { id: p.id } }, body: { ...body, active: v.active } }))
      : unwrap(api.POST('/people', { body }))
  })
  return (
    <Dialog open={!!person} onClose={onClose} title={p ? `Ubah ${p.name}` : 'Orang baru'}>
      <div className="space-y-3">
        <Field label="Nama"><input className={inputCls} value={v.name} onChange={set('name')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Username GitHub"><input className={inputCls} value={v.github_login} onChange={set('github_login')} /></Field>
          <Field label="Peran"><input className={inputCls} placeholder="mis. Backend, QA" value={v.role} onChange={set('role')} /></Field>
        </div>
        <Field label="Catatan"><textarea className={inputCls} rows={2} value={v.notes} onChange={set('notes')} /></Field>
        {p && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={v.active} onChange={set('active')} /> Masih aktif di tim
          </label>
        )}
        <ErrorText error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button variant="primary" disabled={!v.name.trim() || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>Simpan</Button>
        </div>
      </div>
    </Dialog>
  )
}

// ---------- pengingat ----------

function ReminderTab() {
  const rem = useQuery({ queryKey: ['reminder'], queryFn: () => unwrap(api.GET('/settings/reminder')) })
  const [enabled, setEnabled] = useState(true)
  const [time, setTime] = useState('16:30')
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (rem.data) {
      setEnabled(rem.data.enabled)
      setTime(rem.data.time)
    }
  }, [rem.data])
  const save = useApiMutation(() => unwrap(api.PUT('/settings/reminder', { body: { enabled, time } })))
  const test = useApiMutation(() => unwrap(api.POST('/settings/reminder/test')))
  return (
    <div className="card max-w-xl space-y-4 p-5">
      <p className="text-sm text-muted">
        Notifikasi macOS di hari kerja bila sampai jam ini belum ada catatan selain review PR (kegiatan atau keputusan teknis).
        Klik notifikasinya untuk langsung membuka catat cepat.
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Aktifkan pengingat sore
      </label>
      <Field label="Jam pengingat">
        <input type="time" className={`${inputCls} w-36`} value={time} onChange={(e) => setTime(e.target.value)} disabled={!enabled} />
      </Field>
      <ErrorText error={save.error || test.error} />
      <div className="flex gap-2">
        <Button variant="primary" disabled={save.isPending || !time}
          onClick={() => save.mutate(undefined, { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500) } })}>
          {saved ? 'Tersimpan' : 'Simpan'}
        </Button>
        <Button onClick={() => test.mutate(undefined)} disabled={test.isPending}>Kirim contoh notifikasi</Button>
      </div>
    </div>
  )
}
