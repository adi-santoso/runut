import createClient from 'openapi-fetch'
import type { components, paths } from './schema.gen'

export const api = createClient<paths>({ baseUrl: '/api/v1' })

export type Schemas = components['schemas']
export type Sprint = Schemas['Sprint']
export type Project = Schemas['Project']
export type Meta = Schemas['Meta']

/** Ambil data dan ubah error API (problem+json) menjadi exception untuk TanStack Query. */
export async function unwrap<T>(p: Promise<{ data?: T; error?: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error !== undefined) {
    const e = error as { title?: string; detail?: string }
    throw new Error([e.title, e.detail].filter(Boolean).join(': ') || 'Permintaan gagal')
  }
  return data as T
}

export type Activity = Schemas['Activity']
export type ActivityInput = Schemas['ActivityInput']
export type Decision = Schemas['Decision']
export type DecisionInput = Schemas['DecisionInput']
export type QuickParse = Schemas['QuickParse']
export type SyncRun = Schemas['SyncRun']
export type PullRequest = Schemas['PullRequest']
export type PullRequestDetail = Schemas['PullRequestDetail']
export type StatsSummary = Schemas['StatsSummary']
export type PeriodInfo = Schemas['PeriodInfo']
export type Timeline = Schemas['Timeline']
export type TimelineDay = Schemas['TimelineDay']
export type SearchResult = Schemas['SearchResult']
export type TrashItem = Schemas['TrashItem']
export type Category = Schemas['Category']
export type Person = Schemas['Person']
export type PrQueue = Schemas['PrQueue']
export type PrQueueItem = Schemas['PrQueueItem']
