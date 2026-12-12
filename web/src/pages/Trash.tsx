import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FileText, Lightbulb, RotateCcw, Trash2 } from 'lucide-react'
import { api, unwrap, type TrashItem } from '@/api/client'
import { Collapse } from '@/components/Collapse'
import { Button, ErrorText } from '@/components/ui'
import { formatDate, formatDateTime } from '@/lib'

const trashKey = ['trash'] as const
const itemKey = (item: TrashItem) => item.kind + '-' + item.id

async function updateItem(item: TrashItem, action: 'restore' | 'purge') {
  const params = { path: { id: item.id } }
  if (action === 'purge') {
    await unwrap(api.DELETE('/trash/{kind}/{id}', { params: { path: { kind: item.kind, id: item.id } } }))
  } else if (item.kind === 'note') {
    await unwrap(api.POST('/notes/{id}/restore', { params }))
  } else if (item.kind === 'activity') {
    await unwrap(api.POST('/activities/{id}/restore', { params }))
  } else {
    await unwrap(api.POST('/decisions/{id}/restore', { params }))
  }
}

export function Trash() {
  const client = useQueryClient()
  const list = useQuery({ queryKey: trashKey, queryFn: () => unwrap(api.GET('/trash')) })
  const [leaving, setLeaving] = useState<string>()
  const mutation = useMutation({
    mutationFn: async ({ item, action }: { item: TrashItem; action: 'restore' | 'purge' }) => {
      await updateItem(item, action)
      const key = itemKey(item)
      setLeaving(key)
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await new Promise((resolve) => window.setTimeout(resolve, 230))
      }
      client.setQueryData<TrashItem[]>(trashKey, (items) => items?.filter((entry) => itemKey(entry) !== key))
      setLeaving(undefined)
      await client.invalidateQueries()
    },
  })
  const items = list.data ?? []
  const daysLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000))

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Sampah</h1>
        <p className="text-sm text-muted">Kegiatan, keputusan, dan catatan yang dihapus. Dihapus permanen otomatis setelah 30 hari.</p>
      </header>
      <ErrorText error={list.error || mutation.error} />
      {list.data && items.length === 0 && <div className="card animate-enter p-10 text-center text-sm text-muted">Sampah kosong.</div>}
      {items.length > 0 && (
        <ul className="card divide-y divide-line">
          {items.map((item) => {
            const days = daysLeft(item.purge_at)
            return (
              <li key={itemKey(item)}>
                <Collapse open={leaving !== itemKey(item)}>
                  <div className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                    {item.kind === 'activity' ? (
                      <CheckCircle2 className="h-4 w-4 text-accent2" />
                    ) : item.kind === 'note' ? (
                      item.icon ? <span aria-hidden>{item.icon}</span> : <FileText className="h-4 w-4 text-muted" />
                    ) : (
                      <Lightbulb className="h-4 w-4 text-warn" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{item.title}</div>
                      <div className="text-xs text-muted">
                        {item.kind === 'activity' ? 'Kegiatan' : item.kind === 'note' ? (item.children ? `Catatan +${item.children} subhalaman` : 'Catatan') : 'Keputusan teknis'}
                        {' · '}{formatDate(item.date)} · dihapus {formatDateTime(item.deleted_at)} ·{' '}
                        <span className={days <= 3 ? 'text-bad' : ''}>hilang dalam {days} hari</span>
                      </div>
                    </div>
                    <Button onClick={() => mutation.mutate({ item, action: 'restore' })} disabled={mutation.isPending}>
                      <RotateCcw className="h-4 w-4" /> Pulihkan
                    </Button>
                    <Button
                      variant="danger"
                      disabled={mutation.isPending}
                      onClick={() => confirm(`Hapus permanen “${item.title}”? Tindakan ini tidak bisa dibatalkan.`) &&
                        mutation.mutate({ item, action: 'purge' })}
                    >
                      <Trash2 className="h-4 w-4" /> Hapus permanen
                    </Button>
                  </div>
                </Collapse>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
