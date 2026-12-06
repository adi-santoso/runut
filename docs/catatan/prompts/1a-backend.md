# Prompt tahap 1A — Backend Catatan

Kamu bekerja di repo **catatanku** (folder kerja saat ini). Sebelum menulis kode, baca seluruhnya:
`AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md` (terutama §Model data), lalu file yang menjadi contoh pola:
`api/openapi.yaml`, `internal/api/records.go`, `internal/api/views.go`, `internal/store/queries/*.sql`,
`internal/store/migrations/00003_activity_span.sql`, `internal/trash/trash.go`.

Mulai dengan: `git switch main && git switch -c catatan-1a`

## Tujuan
Membangun backend fitur **Catatan** (halaman bersarang): skema, query sqlc, endpoint API, integrasi sampah & pencarian,
dan tes. Belum ada UI di tahap ini.

## Yang dikerjakan

### Migrasi `internal/store/migrations/00004_notes.sql`
- Tabel `notes` persis seperti roadmap §Model data. Constraint: `parent_id <> id`.
- Indeks: `(parent_id, position) WHERE deleted_at IS NULL`, dan `updated_at DESC WHERE deleted_at IS NULL`.
- Down yang benar.

### API (tag `catatan`, semua di `api/openapi.yaml`, lalu `make gen`)
Skema:
- `NoteSummary`: `id, parent_id (nullable), position, title, icon (nullable), project_id (nullable), updated_at,
  has_children, snippet` (≤140 karakter awal `content_text`, dipotong di batas kata).
- `Note`: semua isi `NoteSummary` + `content` (nullable; array blok bebas: `type: array, items: {type: object,
  additionalProperties: true}`), `content_md`, `version`, `source`, `created_at`, `breadcrumbs` (leluhur dari akar:
  `{id, title, icon}`).
- `NoteCreate`: `parent_id?`, `after_id?` (taruh setelah saudara ini; default paling akhir), `title?`, `icon?`,
  `content_md?`, `source?` (web/api/claude).
- `NotePatch`: `version` (wajib), `title?`, `icon?` (string kosong = hapus ikon), `content?`, `content_md?`,
  `content_text?`, `project_id?` (nullable; `null` = kosongkan — pastikan bisa dibedakan dari "tidak dikirim"),
  `source?`.
  - Bila `content` dikirim, `content_md` dan `content_text` wajib (400 bila tidak).
  - Bila hanya `content_md` dikirim: `content` jadi NULL, `content_text` dibuat server dari Markdown.
- `NoteMove`: `parent_id` (nullable = akar), `before_id?` / `after_id?` (salah satu; tanpa keduanya = paling akhir).

Endpoint:
| Method | Path | Hasil |
|---|---|---|
| GET | `/notes` | `{items: NoteSummary[]}` semua catatan aktif, urut `parent_id, position` |
| POST | `/notes` | 201 `Note` |
| GET | `/notes/{id}` | `Note` (404 bila di sampah) |
| PATCH | `/notes/{id}` | `Note`; `version` tidak cocok → **409** problem+json (`title`: "Catatan sudah berubah") |
| POST | `/notes/{id}/move` | `{items: NoteSummary[]}` (pohon lengkap terbaru); masuk ke turunannya sendiri → 400 |
| DELETE | `/notes/{id}` | 204; seluruh subpohon dapat `deleted_at` yang sama |
| POST | `/notes/{id}/restore` | `Note`; memulihkan subpohon yang dihapus bersamaan; bila induk masih di sampah → jadi akar (posisi paling akhir) |

Aturan:
- `version` naik 1 dan `updated_at = now()` pada setiap PATCH yang mengubah isi/judul/ikon/project (`move` tidak — lihat log keputusan roadmap); PATCH tanpa perubahan apa pun tetap sukses tanpa
  menaikkan versi.
- Posisi: nilai tengah antara tetangga; bila jarak < `1e-9`, normalisasi ulang posisi saudara (1, 2, 3, …) dalam
  transaksi yang sama.
- Judul dirapikan (`TrimSpace`); boleh kosong (UI menampilkan "Tanpa judul").

### Sampah & pencarian
- `ListTrash`: tambah jenis `note`, hanya **akar** subpohon yang dihapus (catatan yang induknya tidak ikut terhapus
  pada `deleted_at` yang sama). `TrashItem.kind` enum + `note`. Tambahkan `children` (jumlah turunan ikut terhapus)
  bila tidak merusak klien lama (opsional, nullable).
- Purge `note` (manual & otomatis 30 hari): hapus subpohon permanen. `ExpiredTrash` ikut.
  - Endpoint purge manual `DELETE /trash/{kind}/{id}` saat ini membatasi parameter path `kind` ke
    `[activity, decision]` — tambahkan `note` di enum itu juga (bukan hanya di `TrashItem.kind`), lalu tangani
    `note` di `internal/trash` (purge subpohon). Tanpa ini, hapus permanen catatan dari halaman Sampah gagal 400.
  - Purge hanya menerima **akar** subpohon yang ada di sampah; id turunan yang ikut terhapus → 404.
- `Search`: jenis `note` mencocokkan `title || content_text`; `date` = `updated_at::date`; `subtitle` = jalur
  leluhur ("Proyek › Wawawa") atau "Catatan". `SearchResult.kind` enum + `note`.

### Kode Go
- Handler di `internal/api/notes.go`; fungsi murni di paket baru `internal/notes` dengan tes:
  - `MarkdownToText(md string) string` — buang sintaks (heading `#`, penanda daftar/checkbox, `**`/`_`/`` ` ``,
    `[teks](url)` → `teks`, gambar dihapus, blok kode dipertahankan isinya), spasi dirapikan.
  - `Snippet(text string, n int) string`.
  - Penentu posisi (tengah/normalisasi) dan pemeriksa siklus pohon.
- Konversi ke tipe API di `convert.go`. Daftar kosong → `[]`.

### Dokumentasi
`docs/rancangan-teknis.md`: tabel `notes` di §4, endpoint di §5, subbagian baru §6.7 "Catatan" (aturan isi, versi,
sampah subpohon). Jangan ubah skill Claude dulu (tahap 1D).

## Di luar cakupan
UI apa pun; mention; upload; template; riwayat versi.

## Kriteria selesai
- `make gen`, `make test` lolos; tes baru untuk fungsi di `internal/notes`.
- Uji manual dengan `make dev-api` (port `API_PORT` dari `.dev/env`) + `curl`/`jq`, data berawalan `[UJI]`: buat akar + 2 anak + cucu,
  pindah (termasuk percobaan siklus → 400), PATCH dengan versi salah → 409, PATCH Markdown saja → `content` null &
  `content_text` benar, hapus akar → sampah menampilkan 1 item, pulihkan → subpohon kembali, cari kata dari isi,
  purge. Tempel ringkasan perintah + hasil di laporan, lalu pastikan data uji sudah dihapus permanen.
- Laporan `docs/catatan/laporan/1a.md` sesuai format roadmap §Serah terima. Commit di branch `catatan-1a`.
  Jangan merge, push, atau `make install`.
