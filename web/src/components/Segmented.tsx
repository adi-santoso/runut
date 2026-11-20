import { useLayoutEffect, useRef, type ReactNode } from 'react'

export type SegmentItem<T extends string> = { value: T; label: ReactNode; title?: string; className?: string }

/**
 * Tab / segmented control dengan indikator aktif yang bergeser halus ke pilihan baru.
 * - `pill`: latar indikator di belakang tombol (Sprint/Bulan/Kustom, Pribadi/Manajemen, tema, …)
 * - `underline`: garis 2px di bawah tab (Pengaturan, Antrean PR)
 */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  variant = 'pill',
  role = 'tab',
  label,
  className = '',
  itemClassName,
  indicatorClassName = 'bg-sunken',
}: {
  items: SegmentItem<T>[]
  value: T | null | undefined
  onChange: (v: T) => void
  variant?: 'pill' | 'underline'
  role?: 'tab' | 'radio'
  label?: string
  className?: string
  itemClassName: (on: boolean) => string
  indicatorClassName?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const ind = useRef<HTMLSpanElement>(null)
  const prev = useRef<T | null | undefined>(undefined)
  const applied = useRef('')

  // Indikator diposisikan langsung di DOM: bergeser (transisi) hanya bila pilihan berganti; perubahan ukuran
  // (font termuat, layar diubah) memindahkannya seketika supaya tidak ada geseran saat halaman dimuat.
  useLayoutEffect(() => {
    const el = ref.current
    const i = ind.current
    if (!el || !i) return
    const place = (animate: boolean) => {
      const b = el.querySelector<HTMLElement>(':scope > [data-on="true"]')
      if (!b) {
        i.style.opacity = '0'
        applied.current = ''
        return
      }
      const key = `${b.offsetLeft},${b.offsetTop},${b.offsetWidth},${b.offsetHeight}`
      if (key === applied.current) return
      applied.current = key
      i.classList.toggle('slide-indicator', animate && i.style.opacity === '1')
      i.style.opacity = '1'
      if (variant === 'pill') {
        i.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`
        i.style.height = `${b.offsetHeight}px`
      } else {
        i.style.transform = `translateX(${b.offsetLeft}px)`
      }
      i.style.width = `${b.offsetWidth}px`
    }
    place(prev.current !== undefined && prev.current !== value)
    prev.current = value
    const ro = new ResizeObserver(() => place(false))
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    return () => ro.disconnect()
  }, [value, items.length, variant])

  return (
    <div ref={ref} role={role === 'tab' ? 'tablist' : 'radiogroup'} aria-label={label} className={`relative ${className}`}>
      <span
        ref={ind}
        aria-hidden
        style={{ opacity: 0 }}
        className={`pointer-events-none absolute left-0 ${variant === 'pill' ? 'top-0 rounded-md' : 'bottom-0 h-0.5 rounded-full'} ${indicatorClassName}`}
      />
      {items.map((it) => {
        const on = it.value === value
        return (
          <button
            key={it.value}
            type="button"
            data-on={on}
            role={role}
            aria-selected={role === 'tab' ? on : undefined}
            aria-checked={role === 'radio' ? on : undefined}
            title={it.title}
            onClick={() => onChange(it.value)}
            className={`relative ${itemClassName(on)} ${it.className ?? ''}`}
          >
            {it.label}
          </button>
        )
      })}
    </div>
  )
}
