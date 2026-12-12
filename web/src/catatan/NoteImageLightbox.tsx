import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

type Preview = { src: string; alt: string; left: number; top: number; width: number; height: number; targetWidth: number; targetHeight: number }

export function NoteImageLightbox({ children }: { children: ReactNode }) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    if (!preview) return
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    requestAnimationFrame(() => closeRef.current?.focus())
    return () => { if (dialog?.open) dialog.close() }
  }, [preview])

  function open(target: HTMLImageElement) {
    triggerRef.current = target
    const rect = target.getBoundingClientRect()
    const naturalWidth = positive(target.naturalWidth, positive(rect.width, 1))
    const naturalHeight = positive(target.naturalHeight, positive(rect.height, 1))
    const rectWidth = positive(rect.width, 1)
    const rectHeight = positive(rect.height, 1)
    const factor = Math.min(1, (window.innerWidth * .9) / naturalWidth, (window.innerHeight * .84) / naturalHeight)
    setPreview({
      src: target.currentSrc || target.src,
      alt: target.alt || '',
      left: rect.left,
      top: rect.top,
      width: rectWidth,
      height: rectHeight,
      targetWidth: Math.max(1, Math.round(naturalWidth * factor)),
      targetHeight: Math.max(1, Math.round(naturalHeight * factor)),
    })
  }

  function close() {
    setPreview(null)
    window.setTimeout(() => triggerRef.current?.focus(), 0)
  }

  function activateByKeyboard(event: ReactKeyboardEvent<HTMLDivElement>) {
    if ((event.key !== 'Enter' && event.key !== ' ') || !(event.target instanceof HTMLImageElement)) return
    event.preventDefault()
    event.stopPropagation()
    open(event.target)
  }

  const overlay = preview && createPortal(
    <dialog ref={dialogRef} className="note-image-lightbox" aria-label={preview.alt || 'Pratinjau gambar'} aria-describedby={preview.alt ? 'note-image-lightbox-caption' : undefined}
      onCancel={(event) => { event.preventDefault(); close() }} onClose={() => { if (preview) close() }} onClick={(event) => { if (event.target === event.currentTarget) close() }}>
      <button ref={closeRef} type="button" className="note-image-lightbox-close" aria-label="Tutup pratinjau" onClick={close}>
        <X className="h-5 w-5" />
      </button>
      <img
        src={preview.src}
        alt={preview.alt}
        className="note-image-lightbox-image"
        style={{
          width: preview.targetWidth,
          height: preview.targetHeight,
          '--note-image-from-x': `${preview.left + preview.width / 2 - window.innerWidth / 2}px`,
          '--note-image-from-y': `${preview.top + preview.height / 2 - window.innerHeight / 2}px`,
          '--note-image-from-sx': preview.width / preview.targetWidth,
          '--note-image-from-sy': preview.height / preview.targetHeight,
        } as CSSProperties}
        onClick={(event) => event.stopPropagation()}
      />
      {preview.alt && <p id="note-image-lightbox-caption" className="note-image-lightbox-caption">{preview.alt}</p>}
    </dialog>, document.body,
  )

  return <div className="note-image-lightbox-host" onLoadCapture={(event) => {
    if (event.target instanceof HTMLImageElement && event.target.closest('[data-content-type="image"]')) makeImageAccessible(event.target)
  }} onKeyDownCapture={activateByKeyboard} onClickCapture={(event) => {
    const target = event.target
    if (!(target instanceof HTMLImageElement) || !target.closest('[data-content-type="image"]')) return
    event.preventDefault()
    event.stopPropagation()
    open(target)
  }}>{children}{overlay}</div>
}

function positive(value: number, fallback: number) { return Number.isFinite(value) && value > 0 ? value : fallback }

function makeImageAccessible(image: HTMLImageElement) {
  image.classList.add('note-image-loaded')
  image.tabIndex = 0
  image.setAttribute('role', 'button')
  image.setAttribute('aria-label', image.alt ? `Perbesar gambar: ${image.alt}` : 'Perbesar gambar')
}
