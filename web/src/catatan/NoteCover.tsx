import { useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { ImagePlus, MoveVertical, Trash2, Upload } from 'lucide-react'
import type { Schemas } from '@/api/client'
import { Button, Dialog } from '@/components/ui'
import { Collapse } from '@/components/Collapse'
import { uploadNoteFile } from './noteUpload'
import './noteCover.css'

type Cover = Schemas['NoteCover']
type Preset = NonNullable<Cover['value']>
const presets: Record<Preset, string> = { luminous: 'Luminous', aurora: 'Aurora', senja: 'Senja', hutan: 'Hutan' }

export function NoteCover({ cover, onChange, onMessage }: {
  cover: Cover | null
  onChange: (cover: Cover | null) => void
  onMessage: (message: string) => void
}) {
  const [chooser, setChooser] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [position, setPosition] = useState<number | null>(null)
  const drag = useRef<{ y: number; initial: number; height: number }>(null)
  const file = useRef<HTMLInputElement>(null)
  const photo = cover?.type === 'upload' && cover.id ? cover : null
  const imageURL = photo ? '/api/v1/uploads/' + photo.id + '/cover' : undefined
  const y = position ?? photo?.y ?? 50

  function choose(next: Cover) {
    setPosition(null)
    onChange(next)
    setChooser(false)
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]
    event.target.value = ''
    if (!selected) return
    setProgress(0)
    try {
      const saved = await uploadNoteFile(selected, setProgress)
      if (!saved.mime.startsWith('image/')) throw new Error('Pilih berkas gambar untuk sampul.')
      choose({ type: 'upload', id: saved.id, y: 50 })
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Gagal mengunggah sampul.')
    } finally {
      setProgress(null)
    }
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (position === null || !event.isPrimary || event.button !== 0) return
    drag.current = { y: event.clientY, initial: y, height: event.currentTarget.clientHeight }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const { y: initialY, initial, height } = drag.current
    setPosition(Math.min(100, Math.max(0, Math.round(initial - (event.clientY - initialY) * 100 / Math.max(height, 1)))))
  }

  return (
    <>
      <Collapse open={Boolean(cover)}>
        {cover && <div className="relative mb-5">
          <div
            className="note-cover relative h-48 overflow-hidden rounded-xl border border-line sm:h-[200px]"
            data-note-cover
            data-gradient={cover.type === 'gradient' ? cover.value ?? 'luminous' : undefined}
            data-adjusting={position !== null}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onLostPointerCapture={() => { drag.current = null }}
          >
            {imageURL && <img src={imageURL} alt="" draggable={false}
              className="pointer-events-none h-full w-full animate-fade object-cover"
              style={{ objectPosition: '50% ' + y + '%' }} />}
          </div>
          <div className="absolute right-2 bottom-2 flex max-w-[calc(100%-1rem)] flex-wrap justify-end gap-1 rounded-lg border border-line bg-surface/95 p-1 backdrop-blur">
            {position === null ? <>
              <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setChooser(true)}>Ganti</Button>
              {photo && <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setPosition(y)}>
                <MoveVertical className="size-3" />Atur posisi
              </Button>}
              <Button variant="ghost" className="px-2 py-1 text-xs" title="Hapus sampul" aria-label="Hapus sampul" onClick={() => onChange(null)}>
                <Trash2 className="size-3.5" />
              </Button>
            </> : <>
              <input type="range" min="0" max="100" value={position}
                className="w-20 accent-accent sm:w-32" aria-label="Posisi vertikal sampul" onChange={(event) => setPosition(Number(event.target.value))} />
              <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setPosition(null)}>Batal</Button>
              <Button variant="primary" className="px-2 py-1 text-xs" onClick={() => {
                if (photo) onChange({ ...photo, y: position })
                setPosition(null)
              }}>Simpan posisi</Button>
            </>}
          </div>
        </div>}
      </Collapse>
      {!cover && <Button variant="ghost" className="mb-3 px-2 py-1 text-xs" onClick={() => setChooser(true)}>
        <ImagePlus className="size-4" />Tambah sampul
      </Button>}
      <Dialog open={chooser} onClose={() => { if (progress === null) setChooser(false) }} title="Pilih sampul">
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(presets).map(([value, label]) => (
            <button key={value} type="button" disabled={progress !== null}
              className="group space-y-1.5 rounded-xl p-1.5 text-left text-sm hover:bg-sunken focus-visible:ring-2 focus-visible:ring-accent"
              onClick={() => choose({ type: 'gradient', value: value as Preset })}>
              <span aria-hidden className="note-cover block h-16 rounded-lg border border-line" data-gradient={value} />
              <span className="block truncate px-1 text-muted group-hover:text-ink">{label}</span>
            </button>
          ))}
        </div>
        <div className="mt-3">
          <input type="file" ref={file} accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(event) => void upload(event)} />
          <Button variant="secondary" disabled={progress !== null} onClick={() => file.current?.click()}>
            <Upload className="size-4" />Unggah gambar
          </Button>
          {progress !== null && (
            <progress className="mt-3 h-2 w-full accent-accent" aria-label="Kemajuan unggah sampul" max={100} value={progress} />
          )}
        </div>
      </Dialog>
    </>
  )
}
