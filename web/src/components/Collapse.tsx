import type { ReactNode } from 'react'

/** Isi yang membuka/menutup dengan tinggi beranimasi (trik grid 0fr → 1fr, tanpa mengukur tinggi). */
export function Collapse({ open, children, id }: { open: boolean; children: ReactNode; id?: string }) {
  return (
    <div id={id} className="collapse-grid" data-open={open} inert={!open}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
