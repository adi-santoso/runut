import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CornerDownLeft, PenLine } from 'lucide-react'
import { api, unwrap, type ActivityInput } from '@/api/client'
import { useQuick } from '@/api/hooks'
import { formatDay, formatMinutes } from '@/lib'
import { Button, Dialog, ErrorText, statusLabel } from './ui'
import { SearchPanel, type SearchSelection } from './SearchPanel'
import { Segmented } from './Segmented'

export type PaletteMode = 'catat' | 'cari'

const kindLabel: Record<string, string> = {
  project: 'project', category: 'kategori', duration: 'durasi', time: 'jam', date: 'tanggal',
  status: 'status', priority: 'prioritas', person: 'orang',
}

export function QuickCapture({
  open,
  mode,
  onMode,
  onOpenResult,
  onClose,
  onFullForm,
}: {
  open: boolean
  mode: PaletteMode
  onMode: (m: PaletteMode) => void
  onOpenResult: (r: SearchSelection) => void
  onClose: () => void
  onFullForm: (initial: Partial<ActivityInput>) => void
}) {
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')
  const quick = useQuick()
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text.trim()), 200)
    return () => clearTimeout(t)
  }, [text])
  useEffect(() => {
    if (!open) {
      setText('')
      quick.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const parsed = useQuery({
    queryKey: ['quick-parse', debounced],
    enabled: open && debounced !== '',
    queryFn: () => unwrap(api.POST('/quick/parse', { body: { text: debounced } })),
    placeholderData: (prev) => prev,
  })
  const p = debounced ? parsed.data : undefined
  const blocked = !p || p.tokens.some((t) => t.ok === false) || !p.input.title

  const submit = () => {
    if (blocked || quick.isPending) return
    quick.mutate(text, { onSuccess: () => onClose() })
  }

  const tabs = (
    <Segmented
      className="mb-3 inline-flex rounded-lg border border-line bg-sunken/60 p-0.5 text-xs"
      indicatorClassName="bg-surface shadow-sm"
      items={(['catat', 'cari'] as const).map((m) => ({
        value: m,
        label: <>{m === 'catat' ? 'Catat' : 'Cari'} <kbd className="ml-1 text-[10px] text-faint">⌘{m === 'catat' ? 'K' : '/'}</kbd></>,
      }))}
      value={mode}
      onChange={onMode}
      itemClassName={(on) => `rounded-md px-3 py-1 ${on ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`}
    />
  )

  if (mode === 'cari') {
    return (
      <Dialog open={open} onClose={onClose} title="Cari" wide>
        {tabs}
        <div key="cari" className="animate-enter">
          <SearchPanel key={String(open)} onOpen={onOpenResult} />
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onClose={onClose} title="Catat cepat" wide>
      {tabs}
      <div key="catat" className="animate-enter">
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder="Diskusi refund QRIS #wawawa @keputusan 45m kemarin"
        className="w-full rounded-xl border border-line bg-sunken px-4 py-3 text-base text-ink placeholder:text-faint focus:border-accent focus:outline-none"
      />
      <p className="mt-2 text-[11px] text-faint">
        <b>#project</b> · <b>@kategori</b> · <b>+orang</b> · <b>45m</b>/<b>1.5j</b> · <b>09:00-10:30</b> · <b>kemarin</b>/<b>jumat</b>/<b>12/11</b> ·{' '}
        <b>!todo</b> <b>!tinggi</b>. Tanpa !todo dianggap sudah selesai.
      </p>

      {p && (
        <div className="mt-4 animate-fade space-y-3 rounded-xl border border-line p-3.5 text-sm">
          <div className="font-medium">{p.input.title || <span className="text-faint">(judul kosong)</span>}</div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            <Chip>{formatDay(p.input.date)}</Chip>
            <Chip>{p.category_name}</Chip>
            {p.project_name && <Chip>{p.project_name}</Chip>}
            {p.input.start_time && <Chip>{p.input.start_time}–{p.input.end_time}</Chip>}
            {p.input.duration_min != null && <Chip>{formatMinutes(p.input.duration_min)}</Chip>}
            <Chip>{statusLabel[p.input.status ?? 'done']}</Chip>
            {p.input.priority && <Chip>prioritas {p.input.priority}</Chip>}
          </div>
          {p.tokens.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {p.tokens.map((t, i) => (
                <span key={i} className={`rounded px-1.5 py-0.5 ${t.ok === false ? 'bg-bad/10 text-bad' : 'bg-accent/10 text-accent'}`}>
                  {t.text} <span className="opacity-70">→ {kindLabel[t.kind]}</span>
                </span>
              ))}
            </div>
          )}
          {p.warnings.length > 0 && <ul className="list-disc pl-5 text-xs text-warn">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        </div>
      )}

      <div className="mt-4"><ErrorText error={quick.error} /></div>
      <div className="mt-4 flex justify-between gap-2">
        <Button variant="ghost" onClick={() => onFullForm(p?.input ?? { title: text })}>
          <PenLine className="h-4 w-4" /> Form lengkap
        </Button>
        <Button variant="primary" disabled={blocked || quick.isPending} onClick={submit}>
          Simpan <CornerDownLeft className="h-4 w-4" />
        </Button>
      </div>
      </div>
    </Dialog>
  )
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-line px-2 py-0.5 text-muted">{children}</span>
}
