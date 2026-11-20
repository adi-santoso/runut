import { useSearchParams } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMeta, useSprints } from '@/api/hooks'
import { addDays, formatMonth, formatRange, shiftMonth, todayISO } from '@/lib'
import { inputBase } from '@/components/ui'
import { Segmented } from '@/components/Segmented'

export type PeriodValue =
  | { kind: 'sprint'; number: number }
  | { kind: 'month'; ym: string }
  | { kind: 'custom'; from: string; to: string }

export type PeriodQuery = { period?: string; from?: string; to?: string }

export function toQuery(p: PeriodValue | null): PeriodQuery {
  if (!p) return {}
  if (p.kind === 'sprint') return { period: `sprint:${p.number}` }
  if (p.kind === 'month') return { period: `month:${p.ym}` }
  return { from: p.from, to: p.to }
}

/**
 * Periode yang dipilih, disimpan di URL (`?p=sprint:13`, `?p=month:2026-11`, atau `?from=…&to=…`)
 * supaya bisa di-bookmark dan tombol back browser bekerja.
 */
export function usePeriod(defaultKind: 'sprint' | 'custom' = 'sprint') {
  const [sp, setSp] = useSearchParams()
  const meta = useMeta()
  const raw = sp.get('p')
  let value: PeriodValue | null = null
  if (raw?.startsWith('sprint:')) value = { kind: 'sprint', number: Number(raw.slice(7)) }
  else if (raw?.startsWith('month:')) value = { kind: 'month', ym: raw.slice(6) }
  else if (sp.get('from') || sp.get('to')) {
    const to = sp.get('to') || todayISO()
    value = { kind: 'custom', from: sp.get('from') || addDays(to, -13), to }
  } else if (defaultKind === 'custom') value = { kind: 'custom', from: addDays(todayISO(), -13), to: todayISO() }
  else if (meta.data?.current_sprint) value = { kind: 'sprint', number: meta.data.current_sprint.number }

  const set = (v: PeriodValue) =>
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev)
        n.delete('p')
        n.delete('from')
        n.delete('to')
        n.delete('page')
        if (v.kind === 'custom') {
          n.set('from', v.from)
          n.set('to', v.to)
        } else n.set('p', v.kind === 'sprint' ? `sprint:${v.number}` : `month:${v.ym}`)
        return n
      },
      { replace: false },
    )
  return { value, set, query: toQuery(value) }
}

/** Parameter URL sederhana (filter project, orang, dll.). */
export function useParam(name: string): [string | null, (v: string | null) => void] {
  const [sp, setSp] = useSearchParams()
  return [
    sp.get(name),
    (v) =>
      setSp((prev) => {
        const n = new URLSearchParams(prev)
        if (v == null || v === '') n.delete(name)
        else n.set(name, v)
        if (name !== 'page') n.delete('page')
        return n
      }),
  ]
}

const seg = (on: boolean) =>
  `rounded-md px-2.5 py-1 ${on ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`
const navBtn =
  'grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-ink disabled:opacity-40'

/** Mode Sprint / Bulan / Kustom + navigasi ‹ ›. `title` menggantikan judul besar halaman. */
export function PeriodPicker({ value, onChange, badge }: { value: PeriodValue | null; onChange: (v: PeriodValue) => void; badge?: React.ReactNode }) {
  const sprints = useSprints()
  const meta = useMeta()
  const list = sprints.data ?? []
  const today = todayISO()
  const curNumber = meta.data?.current_sprint?.number

  const switchKind = (k: PeriodValue['kind']) => {
    if (!value || k === value.kind) return
    const anchor = value.kind === 'sprint' ? list.find((s) => s.number === value.number)?.start_date ?? today
      : value.kind === 'month' ? value.ym + '-01' : value.to
    if (k === 'sprint') {
      const s = list.find((s) => s.start_date <= anchor && anchor <= s.effective_end)
      onChange({ kind: 'sprint', number: s?.number ?? curNumber ?? 1 })
    } else if (k === 'month') onChange({ kind: 'month', ym: anchor.slice(0, 7) })
    else if (value.kind === 'sprint') {
      const s = list.find((s) => s.number === value.number)
      onChange({ kind: 'custom', from: s?.start_date ?? addDays(today, -13), to: s?.end_date ?? today })
    } else if (value.kind === 'month') onChange({ kind: 'custom', from: value.ym + '-01', to: addDays(shiftMonth(value.ym, 1) + '-01', -1) })
  }

  let title = '…'
  let sub = ''
  let prev: PeriodValue | null = null
  let next: PeriodValue | null = null
  if (value?.kind === 'sprint') {
    const s = list.find((s) => s.number === value.number)
    title = s?.name ?? `Sprint ${value.number}`
    sub = s ? formatRange(s.start_date, s.end_date) : ''
    if (list.some((s) => s.number === value.number - 1)) prev = { kind: 'sprint', number: value.number - 1 }
    if (list.some((s) => s.number === value.number + 1)) next = { kind: 'sprint', number: value.number + 1 }
  } else if (value?.kind === 'month') {
    title = formatMonth(value.ym)
    prev = { kind: 'month', ym: shiftMonth(value.ym, -1) }
    if (value.ym < today.slice(0, 7)) next = { kind: 'month', ym: shiftMonth(value.ym, 1) }
  } else if (value?.kind === 'custom') {
    const days = Math.round((Date.parse(value.to) - Date.parse(value.from)) / 86_400_000) + 1
    prev = { kind: 'custom', from: addDays(value.from, -days), to: addDays(value.from, -1) }
    if (value.to < today) next = { kind: 'custom', from: addDays(value.to, 1), to: addDays(value.to, days) }
  }

  return (
    <div>
      <Segmented
        label="Jenis periode"
        className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs"
        items={[
          { value: 'sprint', label: 'Sprint' },
          { value: 'month', label: 'Bulan' },
          { value: 'custom', label: 'Kustom' },
        ]}
        value={value?.kind}
        onChange={switchKind}
        itemClassName={seg}
      />
      <div className="mt-3 flex items-center gap-3">
        <button className={navBtn} disabled={!prev} onClick={() => prev && onChange(prev)} aria-label="Periode sebelumnya">
          <ChevronLeft className="h-4 w-4" />
        </button>
        {value?.kind === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" className={`${inputBase} w-auto`} value={value.from} max={value.to}
              onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} aria-label="Dari tanggal" />
            <span className="text-faint">–</span>
            <input type="date" className={`${inputBase} w-auto`} value={value.to} min={value.from}
              onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} aria-label="Sampai tanggal" />
          </div>
        ) : (
          <div key={title} className="min-w-0 animate-enter">
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
              {title}
              {badge}
            </h1>
            {sub && <p className="text-sm text-muted">{sub}</p>}
          </div>
        )}
        <button className={navBtn} disabled={!next} onClick={() => next && onChange(next)} aria-label="Periode berikutnya">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

/** Pilihan project untuk filter. */
export function ProjectFilter({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const meta = useMeta()
  return (
    <select className={`${inputBase} w-auto`} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Filter project">
      <option value="">Semua project</option>
      {meta.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  )
}
