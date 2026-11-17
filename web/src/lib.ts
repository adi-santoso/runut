const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtShort = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })
const fmtTime = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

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
