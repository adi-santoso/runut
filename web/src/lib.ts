const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtShort = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })
const fmtTime = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Tautan internal berupa path satu slash; `//` dan backslash dapat dianggap host eksternal oleh browser. */
export function isInternalLink(url: string) {
  return url.startsWith('/') && !url.startsWith('//') && !/[\\\t\r\n]/.test(url)
}

/** "2026-11-16" → "16 Nov 2026" (tanggal tanpa zona waktu). */
export const formatDate = (d: string) => fmt.format(new Date(d + 'T00:00:00'))
export const formatDay = (d: string) => fmtShort.format(new Date(d + 'T00:00:00'))
export const formatRange = (a: string, b: string) => `${formatDay(a)} – ${formatDate(b)}`
export const formatDateTime = (iso: string) => fmtTime.format(new Date(iso))

/** Tanggal hari ini (zona lokal) sebagai YYYY-MM-DD. */
export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const formatMinutes = (m?: number | null) =>
  m == null ? '' : m >= 60 ? `${Math.floor(m / 60)}j${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`

export type ThemeChoice = 'system' | 'light' | 'dark'

export function setTheme(t: ThemeChoice) {
  document.documentElement.dataset.theme = t
  try {
    localStorage.setItem('theme', t)
  } catch {
    /* penyimpanan tidak tersedia */
  }
}

/** Tambah/kurangi hari pada tanggal YYYY-MM-DD. */
export function addDays(d: string, n: number) {
  const t = new Date(d + 'T00:00:00')
  t.setDate(t.getDate() + n)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

const fmtLong = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
export const formatLong = (d: string) => fmtLong.format(new Date(d + 'T00:00:00'))

const fmtMonth = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })
/** "2026-11" → "November 2026" */
export const formatMonth = (ym: string) => fmtMonth.format(new Date(ym + '-01T00:00:00'))

export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number)
  const t = new Date(y, m - 1 + n, 1)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`
}

export const formatNumber = (n: number) => n.toLocaleString('id-ID')

/** "**tebal**" → bagian teks dengan penanda tebal (untuk ringkasan naratif). */
export function boldParts(s: string) {
  return s.split('**').map((text, i) => ({ text, bold: i % 2 === 1 }))
}
export const stripBold = (s: string) => s.replaceAll('**', '')

/** "5 menit", "3 jam", "2 hari" sejak waktu ISO. */
export function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))
  if (m < 1) return 'baru saja'
  if (m < 60) return `${m} menit`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} jam`
  return `${Math.floor(h / 24)} hari`
}

type Span = { date: string; span_end: string; span_days: number; span_day?: number; status: string }

/** Keterangan rentang kegiatan multi-hari; kosong bila hanya satu hari. */
export function spanText(a: Span) {
  if (a.span_end <= a.date) return ''
  const open = a.status !== 'done'
  if (a.span_day != null) return open ? `hari ke-${a.span_day} · berjalan` : `hari ${a.span_day} dari ${a.span_days}`
  return open ? `berjalan ${a.span_days} hari` : `${a.span_days} hari (${formatDay(a.date)} – ${formatDay(a.span_end)})`
}
