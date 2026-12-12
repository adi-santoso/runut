import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

/** Gaya isian tanpa lebar — pakai bila butuh lebar khusus (w-auto, w-64, …). */
export const inputBase =
  'rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20'
export const inputCls = `w-full ${inputBase}`

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-faint">{hint}</span>}
    </label>
  )
}

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' }) {
  const styles = {
    primary: 'bg-accent text-accent-ink hover:opacity-90',
    secondary: 'border border-line bg-surface text-ink hover:bg-sunken',
    danger: 'border border-bad/40 text-bad hover:bg-bad/10',
    ghost: 'text-muted hover:bg-sunken hover:text-ink',
  }[variant]
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${styles} ${className}`}
    />
  )
}

/** Dialog modal memakai elemen <dialog> bawaan browser (Esc dan fokus ditangani browser). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // Event `close` bawaan juga terpicu saat kita sendiri menutup dialog (open → false), mis. saat pindah dari
  // catat cepat ke form lengkap. Teruskan ke onClose hanya bila dialog masih seharusnya terbuka (Esc dari user),
  // supaya tidak ikut menutup dialog berikutnya.
  const openRef = useRef(open)
  openRef.current = open
  // Selama animasi tutup, isi terakhir tetap ditampilkan (props pemanggil biasanya sudah kosong saat itu).
  const last = useRef({ title, children })
  if (open) last.current = { title, children }
  const [holding, setHolding] = useState(open)
  // Setiap kali dibuka ulang, isi dipasang baru (state form bersih) walau animasi tutup sebelumnya belum selesai.
  const wasOpen = useRef(open)
  const generation = useRef(0)
  if (open && !wasOpen.current) generation.current++
  wasOpen.current = open
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      setHolding(true)
      d.showModal()
      // showModal memfokuskan tombol tutup; pindahkan ke isian pertama.
      d.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select')?.focus()
    }
    if (open) d.classList.remove('closing')
    if (!open && d.open) {
      // Animasi keluar dulu, baru ditutup (tutup paksa setelah 300 ms bila animationend tidak datang).
      d.classList.add('closing')
      const finish = () => {
        d.removeEventListener('animationend', onEnd)
        clearTimeout(t)
        d.classList.remove('closing')
        if (!openRef.current && d.open) d.close()
        setHolding(false)
      }
      const onEnd = (e: AnimationEvent) => e.target === d && finish()
      d.addEventListener('animationend', onEnd)
      const t = setTimeout(finish, 300)
      return () => {
        d.removeEventListener('animationend', onEnd)
        clearTimeout(t)
      }
    }
    if (!open) setHolding(false)
  }, [open])
  const shown = open ? { title, children } : last.current
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => openRef.current && onClose()}
      // Esc: biarkan pemanggil menutup lewat state supaya animasi keluar ikut berjalan.
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`modal card m-auto w-[calc(100%-2rem)] p-0 text-ink ${wide ? 'max-w-2xl' : 'max-w-lg'}`}
    >
      {(open || holding) && (
        <div key={generation.current} className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 id={titleId} className="text-base font-semibold">{shown.title}</h2>
            <button onClick={onClose} className="rounded-md p-1 text-faint hover:bg-sunken hover:text-ink" aria-label="Tutup">
              <X className="h-4 w-4" />
            </button>
          </div>
          {shown.children}
        </div>
      )}
    </dialog>
  )
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  return <p className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{(error as Error).message}</p>
}

export const statusLabel: Record<string, string> = {
  todo: 'Todo',
  in_progress: 'Sedang dikerjakan',
  blocked: 'Terhambat',
  done: 'Selesai',
}

export const resultLabel: Record<string, string> = {
  approved: 'Approved',
  changes_requested: 'Request changes',
  commented: 'Komentar',
}
