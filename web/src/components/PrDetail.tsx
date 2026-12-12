import { RelatedNotes } from './RelatedNotes'
import { useEffect, useState } from 'react'
import { ExternalLink, GitCommitHorizontal, GitMerge } from 'lucide-react'
import { useMeta, usePrDetail, useUpdatePr } from '@/api/hooks'
import { formatDate, formatDateTime, formatNumber } from '@/lib'
import { Button, Dialog, ErrorText, Field, inputCls } from './ui'
import { ResultBadge } from './badges'

const reviewLabel: Record<string, string> = {
  APPROVED: 'Approved', CHANGES_REQUESTED: 'Request changes', COMMENTED: 'Komentar', DISMISSED: 'Dibatalkan',
}
const reviewDot: Record<string, string> = {
  APPROVED: 'bg-ok', CHANGES_REQUESTED: 'bg-warn', COMMENTED: 'bg-accent', DISMISSED: 'bg-faint',
}
const stateLabel: Record<string, string> = { open: 'Open', merged: 'Merged', closed: 'Closed' }

export function PrDetail({ id, onClose }: { id: number | null; onClose: () => void }) {
  const pr = usePrDetail(id)
  const meta = useMeta()
  const update = useUpdatePr()
  const d = pr.data
  const [notes, setNotes] = useState('')
  const [minutes, setMinutes] = useState('')
  const [project, setProject] = useState('')
  useEffect(() => {
    if (!d) return
    setNotes(d.notes ?? '')
    setMinutes(d.review_minutes != null ? String(d.review_minutes) : '')
    setProject(d.project_id != null ? String(d.project_id) : '')
    update.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.id])

  const dirty = d && (notes !== (d.notes ?? '') || minutes !== (d.review_minutes != null ? String(d.review_minutes) : '') ||
    project !== (d.project_id != null ? String(d.project_id) : ''))

  const save = () => {
    if (!d) return
    update.mutate(
      {
        id: d.id,
        body: {
          notes: notes.trim() || null,
          review_minutes: minutes ? Number(minutes) : null,
          ...(project && project !== String(d.project_id ?? '') ? { project_id: Number(project) } : {}),
        },
      },
      { onSuccess: onClose },
    )
  }

  return (
    <Dialog open={id != null} onClose={onClose} title={d ? `${d.repo.replace(/^[^/]+\//, '')} #${d.number}` : 'Pull request'} wide>
      {pr.isError && <ErrorText error={pr.error} />}
      {!d ? (
        <p className="py-6 text-center text-sm text-faint">Memuat…</p>
      ) : (
        <div className="space-y-5 text-sm">
          <div>
            <a href={d.url} target="_blank" rel="noreferrer" className="group inline-flex items-start gap-1.5 text-base font-semibold leading-snug hover:text-accent">
              {d.title} <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-faint group-hover:text-accent" />
            </a>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <ResultBadge result={d.result} round={d.review_round} />
              {d.state && <span className="rounded bg-sunken px-1.5 py-0.5">{stateLabel[d.state]}</span>}
              {d.author_login && <span>oleh <b className="font-medium text-ink">{d.author_login}</b></span>}
              <span>· direview {formatDate(d.review_date)}</span>
              {d.base_ref && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <GitMerge className="h-3 w-3" /> {d.base_ref} ← {d.head_ref}
                </span>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['File berubah', d.changed_files],
              ['Commit', d.commits_count],
              ['Baris', d.additions != null ? `+${formatNumber(d.additions)} −${formatNumber(d.deletions ?? 0)}` : null],
              ['Komentar saya', d.my_comment_count],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-sunken/60 px-3 py-2">
                <dt className="text-[11px] text-faint">{k}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{v ?? '–'}</dd>
              </div>
            ))}
          </dl>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">Review saya</h3>
            {d.reviews.length === 0 ? (
              <p className="text-xs text-faint">Belum ada riwayat dari GitHub (data impor Excel). Jalankan sync untuk melengkapi.</p>
            ) : (
              <ol className="relative space-y-2 border-l border-line pl-4">
                {d.reviews.map((r, i) => (
                  <li key={i} className="relative">
                    <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${reviewDot[r.state] ?? 'bg-faint'}`} />
                    <span className="font-medium">{reviewLabel[r.state] ?? r.state}</span>
                    <span className="text-muted"> · {formatDateTime(r.submitted_at)}</span>
                    {r.comment_count > 0 && <span className="text-muted"> · {r.comment_count} komentar</span>}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {d.commits.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">Commit ({d.commits.length})</h3>
              <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {d.commits.map((c) => (
                  <li key={c.sha} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
                    <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0 text-faint" />
                    {c.url ? (
                      <a href={c.url} target="_blank" rel="noreferrer" className="shrink-0 font-mono text-xs text-accent hover:underline">{c.short_sha}</a>
                    ) : (
                      <span className="shrink-0 font-mono text-xs text-muted">{c.short_sha}</span>
                    )}
                    <span className="min-w-0 flex-1 truncate" title={c.message ?? ''}>{c.message}</span>
                    <span className="hidden shrink-0 text-xs text-faint sm:inline">{c.author_login}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="grid gap-3 sm:grid-cols-[1fr_8rem_12rem]">
            <Field label="Catatan pribadi">
              <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="mis. perlu dicek lagi saat deploy" />
            </Field>
            <Field label="Durasi (menit)">
              <input className={inputCls} type="number" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </Field>
            <Field label="Project">
              <select className={inputCls} value={project} onChange={(e) => setProject(e.target.value)}>
                {!project && <option value="">—</option>}
                {meta.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </section>
          {id !== null && <RelatedNotes kind="pull_request" id={d.id} onOpen={onClose} />}
          <ErrorText error={update.error} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Tutup</Button>
            <Button variant="primary" disabled={!dirty || update.isPending} onClick={save}>Simpan</Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
