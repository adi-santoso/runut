import { RefreshCw } from 'lucide-react'
import { useSync, useSyncRuns } from '@/api/hooks'
import { formatDateTime } from '@/lib'

export function SyncStatus() {
  const runs = useSyncRuns()
  const sync = useSync()
  const last = runs.data?.[0]
  const failed = !!last?.error || sync.isError
  return (
    <div className="rounded-xl border border-line bg-sunken/60 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <span className={`h-2 w-2 rounded-full ${failed ? 'bg-bad' : last ? 'bg-ok' : 'bg-faint'}`} />
          {sync.isPending ? 'Sinkronisasi…' : failed ? 'Sync GitHub gagal' : 'GitHub tersinkron'}
        </div>
        <button
          onClick={() => sync.mutate(undefined)}
          disabled={sync.isPending}
          className="rounded-md p-1 text-muted hover:bg-surface hover:text-ink disabled:opacity-50"
          title="Sync PR sekarang"
          aria-label="Sync PR sekarang"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${sync.isPending ? 'animate-spin' : ''}`} />
        </button>
      </div>
      <div className="mt-1 text-faint">
        {last?.finished_at ? `terakhir ${formatDateTime(last.finished_at)}` : 'belum pernah'} · otomatis tiap 2 jam
      </div>
      {sync.data && !sync.data.error && (
        <div className="mt-1 text-ok">{sync.data.added ?? 0} PR baru · {sync.data.updated ?? 0} diperbarui</div>
      )}
      {(last?.error || sync.error) && <div className="mt-1 text-bad">{last?.error ?? (sync.error as Error).message}</div>}
    </div>
  )
}
