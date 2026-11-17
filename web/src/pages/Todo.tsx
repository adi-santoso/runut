import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { ActivityList } from '@/components/ActivityList'
import { useCapture } from '@/components/capture'
import { Button } from '@/components/ui'
import { todayISO } from '@/lib'

export function Todo() {
  const { openActivity } = useCapture()
  const open = useQuery({
    queryKey: ['activities', 'open'],
    queryFn: () => unwrap(api.GET('/activities', { params: { query: { open: true, per_page: 500 } } })),
  })
  const items = [...(open.data?.items ?? [])].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999'))
  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Todo</h1>
          <p className="text-sm text-muted">Yang belum selesai, urut deadline. Centang untuk menandai selesai.</p>
        </div>
        <Button variant="primary" onClick={() => openActivity({ initial: { status: 'todo', date: todayISO() } })}>
          <Plus className="h-4 w-4" /> Todo baru
        </Button>
      </header>
      <section className="card px-5 py-2">
        <ActivityList items={items} empty="Tidak ada todo terbuka 🎉" />
      </section>
    </div>
  )
}
