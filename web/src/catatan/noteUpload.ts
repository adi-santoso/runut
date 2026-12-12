import type { Schemas } from '@/api/client'

const maxBytes = 25 * 1024 * 1024

export function uploadNoteFile(file: File, onProgress?: (percent: number) => void): Promise<Schemas['Upload']> {
  if (file.size > maxBytes) return Promise.reject(new Error('Ukuran berkas melebihi 25 MB.'))
  return new Promise((resolve, reject) => {
    const body = new FormData()
    body.append('file', file)
    const request = new XMLHttpRequest()
    request.open('POST', '/api/v1/uploads')
    request.responseType = 'json'
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round(event.loaded / event.total * 100))
    }
    request.onload = () => {
      if (request.status >= 200 && request.status < 300 && request.response?.url) {
        resolve(request.response as Schemas['Upload'])
      } else {
        reject(new Error(request.response?.detail || request.response?.title || 'Unggahan gagal. Coba lagi.'))
      }
    }
    request.onerror = () => reject(new Error('Koneksi terputus saat mengunggah.'))
    request.onabort = () => reject(new Error('Unggahan dibatalkan.'))
    request.send(body)
  })
}
