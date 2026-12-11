import { useEffect, useEffectEvent } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export function NoteToast({ message, onUndo, onDismiss }: { message: string; onUndo?: () => void; onDismiss: () => void }) {
  const dismiss = useEffectEvent(onDismiss)
  useEffect(() => {
    const timeout = window.setTimeout(dismiss, 6000)
    return () => window.clearTimeout(timeout)
  }, [message])
  return createPortal(
    <div role="status" className="card fixed bottom-5 left-1/2 z-50 flex max-w-[calc(100%-2rem)] -translate-x-1/2 animate-enter items-center gap-3 bg-surface px-4 py-2.5 text-sm">
      <span>{message}</span>
      {onUndo && <button type="button" className="font-medium text-accent hover:underline" onClick={onUndo}>Batalkan</button>}
      <button type="button" aria-label="Tutup pemberitahuan" className="rounded p-1 text-faint hover:bg-sunken" onClick={onDismiss}><X className="h-4 w-4" /></button>
    </div>,
    document.body,
  )
}
