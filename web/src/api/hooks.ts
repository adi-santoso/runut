import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type ActivityInput, type DecisionInput } from './client'

export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: () => unwrap(api.GET('/meta')) })

/** Setelah data berubah, segarkan semua daftar yang mungkin memuatnya. */
function useInvalidate() {
  const qc = useQueryClient()
  // Datanya kecil: segarkan semua query (dashboard, timeline, PR, sampah, dst.).
  return () => qc.invalidateQueries()
}

export function useSaveActivity() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: ActivityInput }) =>
      id
        ? unwrap(api.PUT('/activities/{id}', { params: { path: { id } }, body: input }))
        : unwrap(api.POST('/activities', { body: input })),
    onSuccess: invalidate,
  })
}

export function useActivityAction() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'complete' | 'delete' | 'restore' | 'duplicate' }) => {
      const params = { params: { path: { id } } }
      switch (action) {
        case 'complete':
          return unwrap(api.POST('/activities/{id}/complete', params))
        case 'restore':
          return unwrap(api.POST('/activities/{id}/restore', params))
        case 'duplicate':
          return unwrap(api.POST('/activities/{id}/duplicate', { ...params, body: {} }))
        case 'delete':
          return unwrap(api.DELETE('/activities/{id}', params))
      }
    },
    onSuccess: invalidate,
  })
}

export function useQuick() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (text: string) => unwrap(api.POST('/quick', { body: { text, source: 'web' } })),
    onSuccess: invalidate,
  })
}

export function useSaveDecision() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: DecisionInput }) =>
      id
        ? unwrap(api.PUT('/decisions/{id}', { params: { path: { id } }, body: input }))
        : unwrap(api.POST('/decisions', { body: input })),
    onSuccess: invalidate,
  })
}

export function useDeleteDecision() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (id: number) => unwrap(api.DELETE('/decisions/{id}', { params: { path: { id } } })),
    onSuccess: invalidate,
  })
}

export function useSyncRuns() {
  return useQuery({ queryKey: ['sync'], queryFn: () => unwrap(api.GET('/sync/runs')), refetchInterval: 120_000 })
}

export function useSync() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: (since?: string) => unwrap(api.POST('/sync/github', { body: since ? { since } : {} })),
    onSuccess: invalidate,
  })
}

export function useFollowUps() {
  return useQuery({ queryKey: ['followups'], queryFn: () => unwrap(api.GET('/follow-ups')), refetchInterval: 300_000 })
}

export function useSprints() {
  return useQuery({ queryKey: ['sprints'], queryFn: () => unwrap(api.GET('/sprints')) })
}

export function usePrDetail(id: number | null) {
  return useQuery({
    queryKey: ['pr', id],
    enabled: id != null,
    queryFn: () => unwrap(api.GET('/pull-requests/{id}', { params: { path: { id: id! } } })),
  })
}

export function useUpdatePr() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: { notes?: string | null; review_minutes?: number | null; project_id?: number } }) =>
      unwrap(api.PATCH('/pull-requests/{id}', { params: { path: { id } }, body })),
    onSuccess: invalidate,
  })
}

/** Mutasi generik yang menyegarkan semua data setelah berhasil (untuk halaman pengaturan & sampah). */
export function useApiMutation<V, R>(fn: (v: V) => Promise<R>) {
  const invalidate = useInvalidate()
  return useMutation({ mutationFn: fn, onSuccess: invalidate })
}

/** Antrean review PR (snapshot di server). Baca DB saja; ambil ulang dari GitHub lewat useRefreshPrQueue. */
export function usePrQueue() {
  return useQuery({ queryKey: ['prqueue'], queryFn: () => unwrap(api.GET('/pr-queue')), refetchInterval: 60_000 })
}

export function useRefreshPrQueue() {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ['prqueue-refresh'],
    mutationFn: () => unwrap(api.POST('/pr-queue/refresh')),
    onSuccess: (data) => qc.setQueryData(['prqueue'], data),
  })
}
