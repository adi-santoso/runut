import { useEffect, useState } from 'react'
import { ExternalLink, GitPullRequest, NotebookText, RefreshCw } from 'lucide-react'
import type { PrQueueItem } from '@/api/client'
import { usePrQueue, useRefreshPrQueue } from '@/api/hooks'
import { useCapture } from '@/components/capture'
import { Segmented } from '@/components/Segmented'
import { ago } from '@/lib'

type Kind = PrQueueItem['kind']

const TABS: { kind: Kind; label: string; empty: string }[] = [
  { kind: 'review', label: 'Perlu kureview', empty: 'Tidak ada PR yang meminta review-mu.' },
  { kind: 'updated', label: 'Ada update', empty: 'Belum ada commit baru di PR yang sudah kamu review.' },
  { kind: 'waiting_author', label: 'Menunggu author', empty: 'Tidak ada PR yang menunggu perbaikan author.' },
]

const stateLabel: Record<string, string> = { APPROVED: 'approve', CHANGES_REQUESTED: 'request changes', COMMENTED: 'komentar' }

/** Snapshot di server dianggap basi setelah 2 menit — sama dengan interval PR Monitor. */
const STALE_MS = 2 * 60_000
let lastAttempt = 0

/** Jumlah PR yang butuh tindakanku (perlu review + ada update); dipakai badge menu. */
export function queueActionCount(items?: PrQueueItem[]) {
  return items?.filter((i) => i.kind !== 'waiting_author').length ?? 0
}

export function PrQueuePanel() {
  const queue = usePrQueue()
  const refresh = useRefreshPrQueue()
  const [tab, setTab] = useState<Kind | null>(null)
  const [, tick] = useState(0)
  const data = queue.data
  const refreshedAt = data?.refreshed_at
  const { mutate, isPending: pending } = refresh

  // Ambil ulang dari GitHub saat dashboard dibuka / kembali dilihat, bila snapshot sudah basi.
  useEffect(() => {
    if (!queue.isSuccess) return
    const maybe = () => {
      if (document.visibilityState !== 'visible' || pending) return
      const age = refreshedAt ? Date.now() - Date.parse(refreshedAt) : Infinity
      if (age > STALE_MS && Date.now() - lastAttempt > STALE_MS) {
        lastAttempt = Date.now()
        mutate()
      }
    }
    maybe()
    const timer = setInterval(() => {
      tick((n) => n + 1)
      maybe()
    }, 60_000)
    window.addEventListener('focus', maybe)
    document.addEventListener('visibilitychange', maybe)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', maybe)
      document.removeEventListener('visibilitychange', maybe)
    }
  }, [queue.isSuccess, refreshedAt, mutate, pending])

  const items = data?.items ?? []
  const byKind = (k: Kind) => {
    const list = items.filter((i) => i.kind === k)
    return k === 'updated' ? list.reverse() : list // update terbaru dulu; lainnya yang paling lama menunggu dulu
  }
  const active = tab ?? TABS.find((t) => byKind(t.kind).length > 0)?.kind ?? 'review'
  const list = byKind(active)
  const error = refresh.error ? (refresh.error as Error).message : data?.error

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <GitPullRequest className="h-4 w-4 text-accent" /> Antrean PR
        </h2>
        <div className="flex items-center gap-2 text-xs text-faint">
          {refreshedAt && <span title={new Date(refreshedAt).toLocaleString('id-ID')}>diperbarui {ago(refreshedAt) === 'baru saja' ? 'baru saja' : `${ago(refreshedAt)} lalu`}</span>}
          <button
            onClick={() => {
              lastAttempt = Date.now()
              refresh.mutate()
            }}
            disabled={refresh.isPending}
            className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink disabled:opacity-60"
            title="Ambil ulang dari GitHub"
            aria-label="Ambil ulang antrean PR dari GitHub"
          >
            <RefreshCw className={`h-4 w-4 ${refresh.isPending ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <Segmented
        variant="underline"
        className="mt-3 flex gap-1 overflow-x-auto border-b border-line text-sm"
        indicatorClassName="bg-accent"
        items={TABS.map((t) => {
          const n = byKind(t.kind).length
          return {
            value: t.kind,
            label: (
              <>
                {t.label}
                <span className={`rounded-full px-1.5 text-[11px] ${n > 0 && t.kind !== 'waiting_author' ? 'bg-accent text-accent-ink' : 'bg-sunken text-muted'}`}>{n}</span>
              </>
            ),
          }
        })}
        value={active}
        onChange={setTab}
        itemClassName={(on) => `flex shrink-0 items-center gap-1.5 px-2.5 py-2 ${on ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`}
      />

      {error && <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-xs text-bad">Gagal mengambil dari GitHub: {error}</p>}
      {queue.isLoading ? (
        <p className="py-6 text-center text-sm text-faint">Memuat…</p>
      ) : list.length === 0 ? (
        <p className="py-6 text-center text-sm text-faint">{refreshedAt || refresh.isPending ? TABS.find((t) => t.kind === active)!.empty : 'Belum pernah diambil dari GitHub.'}</p>
      ) : (
        <ul key={active} className="mt-1 animate-enter divide-y divide-line">
          {list.map((it) => <Row key={`${it.repo}#${it.number}`} it={it} />)}
        </ul>
      )}
    </section>
  )
}

function Row({ it }: { it: PrQueueItem }) {
  const { openPr } = useCapture()
  const age = ago(it.since)
  // Satu project bisa punya beberapa repo (mis. Wawawa: bridge & bridge-web) — repo selalu ditampilkan,
  // project hanya bila namanya berbeda dari repo.
  const repoName = it.repo.split('/')[1] ?? it.repo
  const project = it.project_name && it.project_name.toLowerCase() !== repoName.toLowerCase() ? it.project_name : null
  const dot = it.kind === 'review' ? 'bg-accent' : it.kind === 'updated' ? 'bg-accent2' : 'bg-warn'
  let detail: string
  if (it.kind === 'review') detail = `menunggu ${age}`
  else if (it.kind === 'updated') detail = `${it.new_commits} commit baru · ${age} lalu · review-mu: ${stateLabel[it.my_last_state ?? ''] ?? '-'}`
  else detail = `kamu request changes ${age} lalu`
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <a href={it.url} target="_blank" rel="noreferrer" className="group min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm">
          <span className="truncate group-hover:text-accent">{it.title}</span>
          {it.rereview && <span className="shrink-0 rounded bg-warn/15 px-1.5 py-0.5 text-[11px] font-medium text-warn">review ulang</span>}
          <ExternalLink className="h-3 w-3 shrink-0 text-faint opacity-0 group-hover:opacity-100" />
        </span>
        <span className="mt-0.5 block text-xs text-faint sm:truncate">
          <span className="font-medium text-muted" title={it.repo}>{repoName}#{it.number}</span>
          {project && <> · {project}</>} · {it.author_login ?? 'author'} ·{' '}
          <span className="text-ok">+{it.additions}</span> <span className="text-bad">−{it.deletions}</span> · {it.changed_files} file ·{' '}
          <span className={it.kind === 'review' && Date.now() - Date.parse(it.since) > 86_400_000 ? 'text-warn' : ''}>{detail}</span>
        </span>
      </a>
      {it.pr_id != null && (
        <button onClick={() => openPr(it.pr_id!)} className="mt-0.5 rounded-md p-1 text-faint hover:bg-sunken hover:text-ink" title="Catatan review PR ini" aria-label="Buka catatan review PR">
          <NotebookText className="h-4 w-4" />
        </button>
      )}
    </li>
  )
}
