import { useRef, useState } from 'react'
import { Check, ClipboardCopy, Download, FileSpreadsheet, Presentation, Printer } from 'lucide-react'
import { Button, ErrorText } from '@/components/ui'
import { PeriodPicker, ProjectFilter, useParam, usePeriod } from '@/period'
import { Segmented } from '@/components/Segmented'

/** Laporan dibuat di backend (sama dengan yang diminta Claude lewat API); halaman ini pratinjau + ekspor. */
export function Reports() {
  const period = usePeriod('sprint')
  const [project, setProject] = useParam('project')
  const [aud, setAud] = useParam('versi')
  const audience = aud === 'manajemen' ? 'management' : 'personal'
  const frame = useRef<HTMLIFrameElement>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(period.query)) if (v) params.set(k, v)
  if (project) params.set('project_id', project)
  params.set('audience', audience)
  const url = (format: string, download = false) => `/api/v1/reports/${format}?${params}${download ? '&download=true' : ''}`

  const copyMd = async () => {
    setError(null)
    // ClipboardItem dengan promise menjaga "user activation" walau isi diambil dari server dulu.
    const text = fetch(url('md')).then(async (res) => {
      if (!res.ok) throw new Error((await res.json()).detail ?? 'Gagal membuat laporan')
      return new Blob([await res.text()], { type: 'text/plain' })
    })
    try {
      if (typeof ClipboardItem !== 'undefined') await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })])
      else await navigator.clipboard.writeText(await (await text).text())
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (e) {
      setError(e instanceof Error && e.name === 'NotAllowedError' ? new Error('Browser menolak akses clipboard — pakai tombol .md') : e)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {period.value?.kind === 'custom' && <h1 className="mb-3 text-2xl font-semibold tracking-tight">Laporan</h1>}
          <PeriodPicker value={period.value} onChange={period.set} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProjectFilter value={project} onChange={setProject} />
          <Segmented
            label="Versi laporan"
            className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-sm"
            items={[{ value: 'pribadi' as const, label: 'Pribadi' }, { value: 'manajemen' as const, label: 'Manajemen' }]}
            value={aud === 'manajemen' ? 'manajemen' : 'pribadi'}
            onChange={(v) => setAud(v === 'pribadi' ? null : v)}
            itemClassName={(on) => `rounded-md px-3 py-1.5 ${on ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`}
          />
        </div>
      </header>

      <section className="card flex flex-wrap items-center gap-2 p-3">
        <Button onClick={copyMd}>
          {copied ? <Check className="h-4 w-4 text-ok" /> : <ClipboardCopy className="h-4 w-4" />} {copied ? 'Tersalin' : 'Salin Markdown'}
        </Button>
        <a href={url('md', true)}><Button tabIndex={-1}><Download className="h-4 w-4" /> .md</Button></a>
        <Button onClick={() => frame.current?.contentWindow?.print()}><Printer className="h-4 w-4" /> Cetak / PDF</Button>
        <a href={url('xlsx', true)}><Button tabIndex={-1}><FileSpreadsheet className="h-4 w-4" /> Excel</Button></a>
        <a href={url('slides')} target="_blank" rel="noreferrer"><Button tabIndex={-1} variant="primary"><Presentation className="h-4 w-4" /> Presentasi</Button></a>
        <a href={url('slides', true)} className="text-xs text-muted hover:text-ink">unduh .html</a>
        <span className="ml-auto text-xs text-faint">
          {audience === 'personal' ? 'Lengkap: rasio langsung approve, daftar PR, per author.' : 'Ringkas untuk atasan: tanpa rasio approve & rincian author.'}
        </span>
      </section>
      <ErrorText error={error} />

      {period.value && (
        <iframe ref={frame} key={url('html')} src={url('html')} title="Pratinjau laporan"
          onLoad={(e) => e.currentTarget.classList.remove('opacity-0')}
          className="h-[75vh] w-full rounded-[18px] border border-line bg-surface opacity-0 transition-opacity duration-300" />
      )}
    </div>
  )
}
