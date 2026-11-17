const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtShort = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })

/** "2026-11-16" → "16 Nov 2026" (tanggal tanpa zona waktu). */
export const formatDate = (d: string) => fmt.format(new Date(d + 'T00:00:00'))
export const formatDay = (d: string) => fmtShort.format(new Date(d + 'T00:00:00'))
export const formatRange = (a: string, b: string) => `${formatDay(a)} – ${formatDate(b)}`

export type ThemeChoice = 'system' | 'light' | 'dark'

export function setTheme(t: ThemeChoice) {
  document.documentElement.dataset.theme = t
  try {
    localStorage.setItem('theme', t)
  } catch {
    /* penyimpanan tidak tersedia */
  }
}
