import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type ActivityInput, type DecisionInput } from './client'

export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: () => unwrap(api.GET('/meta')) })

/** Setelah data berubah, segarkan semua daftar yang mungkin memuatnya. */
function useInvalidate() {
  const qc = useQueryClient()
  return () =>
    Promise.all(['meta', 'activities', 'decisions', 'prs', 'sync'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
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
