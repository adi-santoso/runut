import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Search } from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { useMeta, useSync } from '@/api/hooks'
import { ResultBadge } from '@/components/badges'
import { useCapture } from '@/components/capture'
import { Button, inputBase } from '@/components/ui'
import { formatDay, formatNumber } from '@/lib'
import { PeriodPicker, ProjectFilter, useParam, usePeriod } from '@/period'

const PER_PAGE = 100

export function PullRequests() {
  const period = usePeriod('sprint')
  const [project, setProject] = useParam('project')
  const [result, setResult] = useParam('result')
  const [author, setAuthor] = useParam('author')
  const [revised, setRevised] = useParam('revisi')
  const [qParam, setQParam] = useParam('q')
  const [pageParam, setPage] = useParam('page')
  const page = Number(pageParam) || 1
  const [text, setText] = useState(qParam ?? '')
  useEffect(() => {
    const t = setTimeout(() => text !== (qParam ?? '') && setQParam(text.trim() || null), 250)
    return () => clearTimeout(t)
  }, [text, qParam, setQParam])

  const meta = useMeta()
  const sync = useSync()
  const { openPr } = useCapture()
  const query = {
    ...period.query,
    project_id: project ? Number(project) : undefined,
    result: (result || undefined) as 'approved' | 'changes_requested' | 'commented' | undefined,
    author: author || undefined,
    min_round: revised ? 2 : undefined,
    q: qParam || undefined,
    page,
    per_page: PER_PAGE,
  }
  const list = useQuery({
    queryKey: ['prs', query],
    enabled: !!period.value,
    queryFn: () => unwrap(api.GET('/pull-requests', { params: { query } })),
    placeholderData: (prev) => prev,
  })
  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PER_PAGE))
  const authors = (meta.data?.people ?? []).filter((p) => p.github_login)

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {period.value?.kind === 'custom' && <h1 className="mb-3 text-2xl font-semibold tracking-tight">Review PR</h1>}
          <PeriodPicker value={period.value} onChange={period.set} />
        </div>
        <Button onClick={() => sync.mutate(undefined)} disabled={sync.isPending}>
          <RefreshCw className={`h-4 w-4 ${sync.isPending ? 'animate-spin' : ''}`} /> Sync PR
        </Button>
      </header>

      <section className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input className={`${inputBase} w-64 pl-9`} placeholder="Cari judul, repo, #nomor…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Cari PR" />
        </div>
        <ProjectFilter value={project} onChange={setProject} />
        <select className={`${inputBase} w-auto`} value={result ?? ''} onChange={(e) => setResult(e.target.value || null)} aria-label="Filter hasil">
          <option value="">Semua hasil</option>
          <option value="approved">Approved</option>
          <option value="changes_requested">Request changes</option>
          <option value="commented">Komentar</option>
        </select>
        <select className={`${inputBase} w-auto`} value={author ?? ''} onChange={(e) => setAuthor(e.target.value || null)} aria-label="Filter author">
          <option value="">Semua author</option>
          {authors.map((p) => <option key={p.id} value={p.github_login!}>{p.name === p.github_login ? p.name : `${p.name} (${p.github_login})`}</option>)}
        </select>
        <label className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
          <input type="checkbox" checked={!!revised} onChange={(e) => setRevised(e.target.checked ? '1' : null)} className="accent-[rgb(var(--accent))]" />
          Hanya yang perlu revisi
        </label>
        <span className="ml-auto text-sm text-muted">{list.data ? `${formatNumber(total)} PR` : ''}</span>
      </section>

      <section className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="border-b border-line bg-sunken/50 text-left text-xs text-faint">
              <tr>
                <th className="px-4 py-2.5 font-medium">Tanggal</th>
                <th className="px-2 py-2.5 font-medium">Project</th>
                <th className="px-2 py-2.5 font-medium">Pull request</th>
                <th className="px-2 py-2.5 font-medium">Author</th>
                <th className="px-2 py-2.5 font-medium">Hasil</th>
                <th className="px-2 py-2.5 text-right font-medium" title="Komentar saya">Kom.</th>
                <th className="px-2 py-2.5 text-right font-medium">File</th>
                <th className="px-2 py-2.5 text-right font-medium">Commit</th>
                <th className="px-4 py-2.5 text-right font-medium">+/− baris</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((p) => (
                <tr key={p.id} onClick={() => openPr(p.id)} className="cursor-pointer hover:bg-sunken/40">
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted">{formatDay(p.review_date)}</td>
                  <td className="max-w-[9rem] truncate px-2 py-2.5">{p.project_name ?? '—'}</td>
                  <td className="max-w-[26rem] px-2 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium" title={p.title}>{p.title}</span>
                      <a href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="shrink-0 text-faint hover:text-accent" aria-label="Buka di GitHub">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                    <div className="text-xs text-faint">{p.repo.replace(/^[^/]+\//, '')} #{p.number}{p.state === 'open' ? ' · open' : ''}</div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-muted">{p.author_login ?? '—'}</td>
                  <td className="px-2 py-2.5"><ResultBadge result={p.result} round={p.review_round} /></td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-muted">{p.my_comment_count || ''}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-muted">{p.changed_files ?? '–'}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-muted">{p.commits_count ?? '–'}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs tabular-nums">
                    {p.additions != null ? <><span className="text-ok">+{formatNumber(p.additions)}</span> <span className="text-bad">−{formatNumber(p.deletions ?? 0)}</span></> : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.data && items.length === 0 && <p className="py-10 text-center text-sm text-faint">Tidak ada PR yang cocok.</p>}
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2.5 text-sm text-muted">
            Halaman {page} dari {pages}
            <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(String(page - 1))} aria-label="Sebelumnya"><ChevronLeft className="h-4 w-4" /></Button>
            <Button variant="ghost" disabled={page >= pages} onClick={() => setPage(String(page + 1))} aria-label="Berikutnya"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        )}
      </section>
    </div>
  )
}
