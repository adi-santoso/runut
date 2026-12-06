import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, FileText, Lightbulb, RotateCcw, Trash2 } from 'lucide-react'
import { api, unwrap, type TrashItem } from '@/api/client'
import { useApiMutation } from '@/api/hooks'
import { Button, ErrorText } from '@/components/ui'
import { formatDate, formatDateTime } from '@/lib'

export function Trash() {
  const list = useQuery({ queryKey: ['trash'], queryFn: () => unwrap(api.GET('/trash')) })
  const restore = useApiMutation(async (it: TrashItem) => {
    if (it.kind === 'activity') await unwrap(api.POST('/activities/{id}/restore', { params: { path: { id: it.id } } }))
    else if (it.kind === 'note') await unwrap(api.POST('/notes/{id}/restore', { params: { path: { id: it.id } } }))
    else await unwrap(api.POST('/decisions/{id}/restore', { params: { path: { id: it.id } } }))
  })
  const purge = useApiMutation((it: TrashItem) =>
    unwrap(api.DELETE('/trash/{kind}/{id}', { params: { path: { kind: it.kind, id: it.id } } })),
  )
  const items = list.data ?? []
  const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000))

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Sampah</h1>
        <p className="text-sm text-muted">Kegiatan dan keputusan yang dihapus. Dihapus permanen otomatis setelah 30 hari.</p>
      </header>
      <ErrorText error={restore.error || purge.error} />
      {list.data && items.length === 0 && <div className="card p-10 text-center text-sm text-muted">Sampah kosong.</div>}
      {items.length > 0 && (
        <ul className="card divide-y divide-line">
          {items.map((it) => (
            <li key={`${it.kind}-${it.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              {it.kind === 'activity' ? (
                <CheckCircle2 className="h-4 w-4 text-accent2" />
              ) : it.kind === 'note' ? (
                <FileText className="h-4 w-4 text-muted" />
              ) : (
                <Lightbulb className="h-4 w-4 text-warn" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{it.title}</div>
                <div className="text-xs text-muted">
                  {it.kind === 'activity' ? 'Kegiatan' : it.kind === 'note' ? (it.children ? `Catatan + ${it.children} turunan` : 'Catatan') : 'Keputusan teknis'} · {formatDate(it.date)} · dihapus {formatDateTime(it.deleted_at)} ·{' '}
                  <span className={daysLeft(it.purge_at) <= 3 ? 'text-bad' : ''}>hilang dalam {daysLeft(it.purge_at)} hari</span>
                </div>
              </div>
              <Button onClick={() => restore.mutate(it)} disabled={restore.isPending}>
                <RotateCcw className="h-4 w-4" /> Pulihkan
              </Button>
              <Button
                variant="danger"
                disabled={purge.isPending}
                onClick={() => confirm(`Hapus permanen "${it.title}"? Tindakan ini tidak bisa dibatalkan.`) && purge.mutate(it)}
              >
                <Trash2 className="h-4 w-4" /> Hapus permanen
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
