import { resultLabel } from './ui'

export function ResultBadge({ result, round }: { result: string; round?: number }) {
  const cls = result === 'approved' ? 'bg-ok/15 text-ok' : result === 'changes_requested' ? 'bg-warn/15 text-warn' : 'bg-accent/10 text-accent'
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {round != null && round > 1 && <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[11px] font-medium text-warn">Ronde {round}</span>}
      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>{resultLabel[result] ?? result}</span>
    </span>
  )
}

/** Titik warna project/kategori (warna dari master data, cadangan abu-abu). */
export function Dot({ color, className = '' }: { color?: string | null; className?: string }) {
  return <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${color ? '' : 'bg-faint'} ${className}`} style={color ? { background: color } : undefined} />
}
