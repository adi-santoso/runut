---
name: tracker-aktivitas
description: Mencatat & membaca log kerja tech lead lewat API lokal catatanku (http://localhost:7777). Pakai saat user minta "catat …", "catat progres …", "tambah kegiatan/todo/keputusan", "cek/update PR ku hari ini", "PR mana yang perlu kureview", "tanggal X ngapain", "todo apa yang belum selesai", "ringkasan/laporan sprint N atau bulan X", "buat catatan …", "tulis di catatan X", atau "baca catatan X".
---

# catatanku — log kerja tech lead (lewat API)

Semua data ada di aplikasi lokal **catatanku** (Go + PostgreSQL), berjalan sebagai layanan di
`http://localhost:7777`. **Semua baca/tulis lewat API** — jangan menulis langsung ke database dan jangan
mengubah Excel lama di `arsip/` (sudah tidak dipakai). Spesifikasi lengkap: `GET /api/openapi.json`
(atau buka `http://localhost:7777/api/docs`). Bahasa UI & data: Indonesia, zona waktu WIB.

```bash
B=http://localhost:7777/api/v1
curl -s $B/healthz            # cek server; bila mati: ./bin/catatanku status (atau make install)
curl -s $B/meta               # project, kategori, orang (id & nama), sprint berjalan, hari ini
```

## Aturan mencatat

- Yang user suruh catat = **sudah selesai** (status `done`, default). Pakai `todo` / `in_progress` / `blocked`
  hanya bila user bilang belum dikerjakan; untuk todo boleh isi `priority` (rendah/sedang/tinggi) & `deadline`.
- Isi `"source": "claude"` pada setiap tulisan dari Claude.
- Review PR **tidak** dicatat manual sebagai kegiatan — ditarik dari GitHub lewat sync.
- Keputusan teknis (pilih A vs B, standar baru, arsitektur) dicatat sebagai **keputusan** (`/decisions`), bukan kegiatan biasa.
- Setelah mencatat, laporkan ke user apa yang tersimpan (tanggal, project, kategori, judul).

## Resep

**Catat cepat (paling mudah)** — satu kalimat dengan penanda; cek dulu dengan `/quick/parse` bila ragu:
```bash
curl -s -X POST $B/quick -H 'content-type: application/json' \
  -d '{"text":"Meeting weekly progress dengan tim Wawawa #wawawa @meeting 1j kemarin +anas","source":"claude"}'
```
Penanda: `#project` · `@kategori` (meeting, analisa, keputusan, coding, planning, insiden, arsitektur, dokumentasi, 1:1, lainnya) ·
`+orang` · durasi `45m` / `1.5j` · jam `09:00-10:30` · tanggal `hari ini` / `kemarin` / `jumat` / `jumat lalu` / `12/11` / `2026-11-12` ·
`!todo` `!progress` `!blocked` `!tinggi` `!sedang` `!rendah`. Token yang tidak dikenali → 400 (perbaiki, jangan dipaksa).
Tanpa `@kategori`, kategori ditebak dari kata kunci (cadangan "Lainnya").

**Catat lengkap** (id dari `/meta`):
```bash
curl -s -X POST $B/activities -H 'content-type: application/json' -d '{
  "date":"2026-11-17","project_id":17,"category_id":5,"title":"Analisa server dev mati (OOM)",
  "start_time":"09:00","end_time":"10:30","notes":"…","person_ids":[9],
  "links":[{"url":"https://…","label":"laporan insiden"}],"source":"claude"}'
```
Ubah: `GET /activities/{id}` lalu `PUT /activities/{id}` dengan **objek lengkap** (PUT mengganti semua field).
Selesai: `POST /activities/{id}/complete`. Hapus (ke sampah, bisa dipulihkan 30 hari): `DELETE /activities/{id}`.

**Todo beberapa hari** — `date` = tanggal mulai, `end_date` = tanggal selesai (opsional; kegiatan yang sudah lewat dan
berlangsung beberapa hari, mis. "catat migrasi user 24–26 Nov" → `date` 24, `end_date` 26, status done). Todo yang
`in_progress`/`blocked` otomatis membentang sampai hari ini; respons berisi `span_end`, `span_days` (hari kerja), `progress`.
"catat progres X: …" → cari todo terbuka yang cocok (`GET /activities?open=true&q=X`; bila ragu, tanya user), lalu:
```bash
curl -s -X POST $B/activities/42/progress -H 'content-type: application/json' \
  -d '{"note":"tabel order selesai dimigrasi","source":"claude"}'     # date default hari ini; todo → in_progress
```
Ubah/hapus progres: `PUT` / `DELETE /activities/{id}/progress/{progressId}`. Tandai selesai tetap lewat `/complete`.

**Keputusan teknis**:
```bash
curl -s -X POST $B/decisions -H 'content-type: application/json' -d '{
  "date":"2026-11-17","project_id":17,"title":"Batasi memori container dev",
  "context":"…","options":"…","decision":"…","rationale":"…","consequences":"…","source":"claude"}'
```

**PR (GitHub)** — "update/cek PR ku hari ini":
```bash
curl -s -X POST $B/sync/github -H 'content-type: application/json' -d '{"since":"2026-11-17"}'   # → found/added/updated
curl -s "$B/pull-requests?from=2026-11-17&to=2026-11-17&per_page=500"
```
Sync juga berjalan otomatis tiap 2 jam (Sen–Jum 08–19). Filter: `project_id`, `result` (approved/changes_requested/commented),
`author`, `min_round=2` (perlu revisi), `q`. Catatan/durasi manual: `PATCH /pull-requests/{id}`.

**Menjawab pertanyaan**:
| Pertanyaan | Endpoint |
|---|---|
| "tanggal X ngapain" | `GET /timeline?from=X&to=X` |
| PR mana yang perlu kureview / ada update | `POST /pr-queue/refresh` (data terbaru) atau `GET /pr-queue` — `kind`: `review`, `updated`, `waiting_author` |
| todo yang belum selesai | `GET /follow-ups` (todo terbuka + PR menunggu author) atau `GET /activities?open=true` |
| cari sesuatu | `GET /search?q=kata+kunci` |
| angka/ringkasan periode | `GET /stats/summary?period=sprint:13` (`narrative.personal` / `narrative.management`) |

Periode: `period=sprint:current`, `sprint:13`, `month:2026-11`, atau `from=…&to=…`.

**Laporan** — "buatkan laporan sprint 13 (untuk manajemen)":
```bash
curl -s "$B/reports/md?period=sprint:13&audience=personal"              # Markdown (tampilkan ke user)
curl -s -o laporan.xlsx "$B/reports/xlsx?period=sprint:13"               # Excel
curl -s -o slide.html "$B/reports/slides?period=month:2026-11&audience=management"  # presentasi 1 file
```
`audience=management` menyembunyikan rasio langsung approve, rincian author, dan daftar PR per baris.
Format: `md`, `html` (siap cetak/PDF), `slides`, `xlsx`. Di web: menu **Laporan**. Bila user ingin gaya lain,
ambil data dari `/stats/summary`, `/timeline`, `/pull-requests` lalu tulis sendiri — jangan mengarang angka.

## Lain-lain

- Sprint 2 mingguan, nomor & tanggal bisa diubah (`PATCH /sprints/{id}`); akhir pekan ikut sprint sebelumnya.
- Master data: `/projects` (+ pola repo GitHub `/projects/{id}/repos`), `/categories`, `/people`.
- Sampah: `GET /trash`, pulihkan `POST /activities/{id}/restore` / `POST /decisions/{id}/restore`.
- Backup database harian 03:00 (`GET /backups`, `POST /backups` untuk backup sekarang).

## Catatan

Gunakan halaman Catatan untuk permintaan seperti "buat catatan …", "tulis di catatan X", atau "baca catatan X". Perintah singkat "catat …" tetap membuat kegiatan.

```bash
curl -fsS "$B/notes" | jq '.items[] | {id, parent_id, title}'
curl -fsS "$B/notes/42" | jq '{title, version, content_md}'
curl -fsS -X POST "$B/notes" -H 'content-type: application/json' \
  -d '{"title":"Catatan desain","content_md":"## Agenda\n\nIsi catatan","source":"claude"}'
curl -fsS -X PATCH "$B/notes/42" -H 'content-type: application/json' \
  -d '{"version":3,"title":"Catatan desain terbaru","source":"claude"}'
```

Tentukan `parent_id` saat membuat subhalaman. Saat mengubah halaman, ambil `version` dari GET. Bila PATCH mengembalikan 409, baca ulang isi dan versinya sebelum menyesuaikan perubahan. PATCH dengan `content_md` mengganti seluruh isi dan format blok kaya dapat hilang.

Untuk menambah notulen, ringkasan, atau tindak lanjut, gunakan `append` agar format blok lama tetap utuh.

```bash
curl -fsS -X POST "$B/notes/42/append" -H 'content-type: application/json' \
  -d '{"content_md":"### Tindak lanjut\n\n- [ ] Konfirmasi rancangan dengan [@Tim](catatanku://project/17).","source":"claude"}'
```

Rujukan memakai `[@Label](catatanku://jenis/id)` dengan jenis `project`, `person`, `pull_request`, `activity`, `decision`, atau `note`. Ambil ID project dan orang dari `/meta` dan ID PR dari `/pull-requests`. Untuk membuat notulen di bawah halaman lain, cari ID induk lewat `/notes`, lalu buat catatan dengan `parent_id`, judul, dan isi Markdown.

```bash
curl -fsS -X POST "$B/notes" -H 'content-type: application/json' \
  -d '{"parent_id":42,"title":"Notulen meeting","content_md":"## Agenda\n\n## Keputusan","source":"claude"}'
```

Untuk membuat catatan rutin dari template, ambil pilihan dari `GET /notes/templates` lalu kirim `template_id` ke `POST /notes`. Contoh notulen meeting weekly Wawawa di bawah catatan induk ID 42:

```bash
curl -fsS "$B/notes/templates" | jq '.[] | {id, title}'
curl -fsS -X POST "$B/notes" -H 'content-type: application/json' \
  -d '{"template_id":1,"parent_id":42,"title":"Notulen meeting weekly Wawawa","source":"claude"}'
```

ID template pada contoh mengikuti hasil daftar di aplikasi. Variabel `{{tanggal}}`, `{{tanggal_pendek}}`, `{{sprint}}`, dan `{{judul_induk}}` diisi oleh server ketika template dipakai.
