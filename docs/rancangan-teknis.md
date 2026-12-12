# catatanku — Rancangan Teknis (draft v0.1)

Turunan dari [fitur.md](fitur.md). Kode fitur (A1, B2, …) merujuk ke dokumen itu.

---

## 1. Arsitektur

```
 Browser (localhost:7777)        Claude / AI lain (curl)
          │  React SPA                     │
          └──────────────┬─────────────────┘
                         ▼  HTTP JSON  /api/v1  (OpenAPI)
 ┌──────────────────────────── catatanku (1 binary Go) ───────────────────────────┐
 │  HTTP router ─ handler (kode dari OpenAPI) ─ service ─ repository (sqlc)       │
 │  Penjadwal internal: sync GitHub · backup · pengingat · sprint · bersih sampah │
 │  File frontend hasil build di-embed (go:embed)                                 │
 └───────────────┬──────────────────────────────┬─────────────────────────────────┘
                 ▼                              ▼
     PostgreSQL 18 lokal (db catatanku)   GitHub GraphQL API (token dari `gh auth token`)
```

- **Satu pintu tulis:** semua perubahan data lewat API. Web, Claude, dan skrip memakai endpoint yang sama → aturan (default Done, pengenalan catat cepat, validasi) hanya ditulis sekali di backend.
- **Spec-first:** `api/openapi.yaml` adalah sumber kebenaran. Dari situ dibuat kode server Go dan tipe TypeScript untuk frontend, jadi kontrak API tidak bisa menyimpang diam-diam.
- **Zona waktu:** semua tanggal/jam yang dilihat user dalam **Asia/Jakarta (WIB)**; timestamp disimpan `timestamptz`.

## 2. Teknologi

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Bahasa backend | Go 1.27 | sama dengan wawawa-payment-bridge, satu binary |
| Router | `chi` | ringan, standar `net/http` |
| Kontrak API | OpenAPI 3.1 + `oapi-codegen` (strict server) | handler bertipe dari spec |
| Database | PostgreSQL 18 (Homebrew, sudah jalan) | sesuai permintaan |
| Akses DB | `pgx/v5` + `sqlc` | query SQL biasa, hasil bertipe |
| Migrasi | `goose` (file SQL di-embed, jalan otomatis saat start) | |
| GitHub | GraphQL API, token dari `gh auth token` | satu query dapat PR + review + commit + file berubah (sudah diuji) |
| Excel | `excelize` | ekspor laporan + impor data lama |
| Frontend | React 19 + Vite + TypeScript + Tailwind 4 | sama dengan wawawa-payment-bridge-web |
| Komponen UI | shadcn/ui (Radix), `cmdk` untuk ⌘K, `lucide-react` | |
| Data & form | TanStack Query, React Router, react-hook-form + zod | |
| Grafik | Recharts | |
| Tipe API di FE | `openapi-typescript` + `openapi-fetch` | |
| Notifikasi | `terminal-notifier` (brew) — bisa klik untuk membuka app; cadangan `osascript` | belum terpasang, akan di-install |
| Service macOS | launchd (`~/Library/LaunchAgents/com.catatanku.plist`) | jalan otomatis saat login |

## 3. Struktur folder

```
catatanku/                      ← repo git (baru di-init)
├─ cmd/catatanku/               main: serve, install, uninstall, status, backup, import-xlsx
├─ internal/
│  ├─ api/                      handler (implementasi spec)
│  ├─ service/                  logika: activity, decision, pr, sprint, report, stats
│  ├─ store/                    query sqlc + migrations/*.sql
│  ├─ github/                   klien GraphQL + pemetaan ke PR
│  ├─ quickparse/               pengenal teks catat cepat (B2)
│  ├─ report/                   template md / html presentasi / xlsx
│  ├─ scheduler/                job berkala
│  ├─ backup/                   pg_dump + rotasi 30 hari
│  ├─ notify/                   pengingat sore
│  └─ importer/                 impor work_logs_adi.xlsx (H3)
├─ api/openapi.yaml
├─ web/                         React app (Vite) → build ke web/dist (di-embed)
├─ docs/  mockup/
├─ arsip/work_logs_adi.xlsx     Excel lama (read-only)
├─ backup/                      hasil pg_dump harian
├─ .claude/skills/tracker-aktivitas/   skill diperbarui ke API
├─ AGENTS.md  Makefile  README.md
```

Perintah `make`: `dev` (Go :7778 + Vite :5173 dengan proxy `/api`, memakai salinan DB `catatanku_dev`, scheduler mati; port & DB per worktree lewat `.dev/env` dari `dev-setup`), `dev-db`/`dev-db-reset`/`dev-db-drop` (`scripts/dev-db.sh`), `gen` (sqlc + oapi-codegen + tipe TS), `build` (web lalu binary ke `bin/catatanku`), `install` (build + pasang launchd), `test`.

## 4. Skema database

Konvensi: `id bigint identity`, `created_at`/`updated_at timestamptz`, `deleted_at` untuk soft delete (A2), enum PostgreSQL untuk status.

### Master data
| Tabel | Kolom penting | Catatan |
|---|---|---|
| `projects` | name (unik), color, archived_at | G1 |
| `project_repos` | project_id, pattern (unik) | mis. `konnco/wawawa-payment-bridge*` → Wawawa (C1) |
| `categories` | name (unik), color, icon, sort_order, is_system, archived_at | `PR Review` = sistem, tidak bisa dihapus (G2) |
| `people` | name, github_login (unik, boleh kosong), role, active, notes | G3 |
| `person_projects` | person_id, project_id | |
| `settings` | key, value (jsonb) | jam pengingat, interval sync, dll. |

### Sprint
| Tabel | Kolom | Catatan |
|---|---|---|
| `sprints` | number (unik), name, start_date, end_date, goal | constraint: rentang tidak boleh tumpang tindih |

- **Rentang efektif** sprint untuk statistik = `start_date` s/d hari sebelum sprint berikutnya mulai → akhir pekan setelah Jumat ikut sprint yang baru selesai.
- Data awal: 11 = 5–16 Okt, 12 = 19–30 Okt, 13 = 2–13 Nov, 14 = 16–27 Nov 2026.
- Edit tanggal dengan opsi `geser_berikutnya` → sprint sesudahnya digeser sejumlah hari yang sama (D1).
- Job harian membuat sprint berikutnya (nomor +1, mulai 14 hari setelah sprint terakhir mulai) bila belum ada.

### Pencatatan
| Tabel | Kolom | Catatan |
|---|---|---|
| `activities` | date, start_time?, end_time?, duration_min?, project_id, category_id, title, notes (markdown), status (`todo`/`in_progress`/`blocked`/`done`, default `done`), priority?, deadline?, completed_at?, end_date? (tanggal selesai manual untuk kegiatan beberapa hari), tags text[], source (`web`/`api`/`claude`/`import`), deleted_at | B1, B3. Bila jam mulai+selesai ada, durasi dihitung otomatis |
| `activity_people` | activity_id, person_id | |
| `decisions` | date, project_id, title, context, options, decision, rationale, consequences, status (`proposed`/`accepted`/`superseded`), superseded_by_id?, deleted_at | B4 |
| `decision_people` | decision_id, person_id | |
| `links` | entity_type (`activity`/`decision`/`pull_request`), entity_id, url, label | link ganda untuk semua entitas |

### Review PR
| Tabel | Kolom | Catatan |
|---|---|---|
| `pull_requests` | repo, number (unik bersama), url, title, author_login, author_person_id?, project_id, state (`open`/`merged`/`closed`), base_ref, head_ref, changed_files, commits_count, additions, deletions, first_review_at, review_date (WIB), result (`approved`/`changes_requested`/`commented`), review_round, my_comment_count, review_minutes?, notes, project_overridden (bool), synced_at | C1–C2 |
| `pr_reviews` | pr_id, github_review_id (unik), state, submitted_at, comment_count | riwayat tiap review saya |
| `pr_commits` | pr_id, sha, message_headline, author_login, committed_at, url | daftar commit + link (C1) |
| `sync_runs` | started_at, finished_at, trigger (`manual`/`jadwal`/`api`), since, until, found, added, updated, error | jejak sync |
| `activity_progress` | activity_id, date, note, source | catatan progres harian todo multi-hari; progres pertama pada todo `todo` → `in_progress` |
| `pr_queue` | repo+number (kunci), url, title, author_login, project_id?, kind (`review`/`updated`/`waiting_author`), rereview, since, additions, deletions, changed_files, new_commits, my_last_state, my_last_review_at, pr_updated_at | antrean review PR — snapshot GitHub, ditimpa tiap refresh, **bukan** catatan kerja (tidak masuk statistik/laporan) |

### Catatan
| Tabel | Kolom | Catatan |
|---|---|---|
| `notes` | parent_id? (NULL = akar; `parent_id <> id`), position (double, nilai tengah antar saudara), title (boleh kosong), icon? (emoji), content? (jsonb blok editor; NULL bila isi hanya dari Markdown), content_md, content_text (teks polos untuk pencarian), md_appendix (tambahan API yang belum masuk ke blok), project_id?, version (optimistic concurrency), source, created_at, updated_at, deleted_at | halaman bersarang gaya Notion (§6.7). Indeks `(parent_id, position)` dan `updated_at DESC`, keduanya `WHERE deleted_at IS NULL` |

Baris "Review PR (n PR) di project" **tidak disimpan** — dihitung dari `pull_requests` per (tanggal, project), sehingga tidak bisa tidak sinkron.

## 5. API (`/api/v1`)

Format error: `application/problem+json`. List memakai `?page&per_page`, filter periode `?from=YYYY-MM-DD&to=YYYY-MM-DD` atau `?period=sprint:14` / `month:2026-11`.

| Area | Endpoint |
|---|---|
| Meta | `GET /meta` (kategori, project, orang, status, sprint berjalan) · `GET /healthz` |
| Kegiatan | `GET/POST /activities` · `GET/PATCH/DELETE /activities/{id}` · `POST /activities/{id}/restore` · `POST /activities/{id}/duplicate` |
| Catat cepat | `POST /quick/parse` (teks → usulan field, untuk preview) · `POST /quick` (parse + simpan) |
| Todo | `GET /activities?status=open` · `POST /activities/{id}/complete` · `POST /activities/{id}/progress` · `PUT/DELETE /activities/{id}/progress/{progressId}` |
| Catatan | `GET/POST /notes` · `GET/PATCH/DELETE /notes/{id}` · `POST /notes/{id}/append` · `POST /notes/{id}/move` · `POST /notes/{id}/restore` (§6.7) |
| Keputusan | `GET/POST /decisions` · `GET/PATCH/DELETE /decisions/{id}` · `POST /decisions/{id}/restore` |
| PR | `GET /pull-requests` (filter project/hasil/author/min_round/q, + total) · `GET /pull-requests/{id}` (+ review, commit) · `PATCH /pull-requests/{id}` (catatan, durasi, project) |
| Sync | `POST /sync/github` `{since?, until?}` · `GET /sync/runs` |
| Antrean PR | `GET /pr-queue` · `POST /pr-queue/refresh` |
| Sprint | `GET/POST /sprints` · `PATCH /sprints/{id}` `{…, shift_following}` · `GET /sprints/current` |
| Master | `GET/POST/PATCH /projects`, `/projects/{id}/repos` · `/categories` · `/people` |
| Tampilan | `GET /stats/summary` (KPI, per hari/project/kategori/author, ringkasan naratif pribadi & manajemen, pembanding periode sebelumnya) · `GET /timeline` (default 14 hari) · `GET /follow-ups` · `GET /search?q=` (kegiatan, PR, keputusan, catatan) |
| Laporan | `GET /reports/{md\|html\|slides\|xlsx}?period=sprint:13&audience=personal\|management[&download=true]` |
| Pengingat | `GET/PUT /settings/reminder` `{enabled, time}` · `POST /settings/reminder/test` |
| Sampah | `GET /trash` · `DELETE /trash/{activity\|decision\|note}/{id}` (hapus permanen); otomatis bersih setelah 30 hari (bareng backup harian). Catatan tampil sebagai akar subpohon + `children` |
| Sistem | `GET/PATCH /settings` · `POST /backups` · `GET /backups` |
| Dokumentasi | `GET /api/docs` (Swagger UI / Scalar dari spec yang sama) |

Contoh pemakaian oleh Claude:
```
POST /api/v1/quick   {"text": "Diskusi arsitektur refund QRIS #wawawa @keputusan 45m"}
POST /api/v1/sync/github {"since": "2026-11-16"}
GET  /api/v1/reports/md?period=sprint:13&audience=management
```

## 6. Logika penting

### 6.1 Sinkronisasi GitHub (C1)
1. Ambil token: `gh auth token` (tidak disimpan di DB).
2. GraphQL `search(is:pr reviewed-by:<login> updated:>=<since-1hari>)` → per PR: metadata, `changedFiles`, `additions/deletions`, `commits` (paginasi 100), `reviews(author:<login>)` + jumlah komentar.
3. Abaikan PR yang review terakhir saya < `since`, atau review pertama > `until`.
4. Hitung: `review_date` = review pertama (WIB), `result` = keputusan terakhir bukan COMMENTED, `review_round` = jumlah CHANGES_REQUESTED + 1 bila approved (lainnya max(jumlah,1)).
5. Upsert `pull_requests`, `pr_reviews`, `pr_commits`; project dari `project_repos` (kecuali `project_overridden`); repo tanpa pemetaan → project baru bernama repo + pemetaan otomatis; author baru → `people` baru.
6. Catat ke `sync_runs`. Jadwal: tiap 2 jam, Sen–Jum 08:00–19:00, plus tombol/API.

### 6.1b Antrean review PR (dashboard)
Dua `search` GraphQL (biaya 1 poin masing-masing), PR draft diabaikan:
- `is:pr is:open user-review-requested:<login>` → **Perlu kureview** (hanya request langsung, bukan tim). `since` = event REVIEW_REQUESTED terakhir untuk saya; `rereview` bila saya pernah review.
- `is:pr is:open reviewed-by:<login>` → review terakhir saya (APPROVED/CHANGES_REQUESTED/COMMENTED) dibandingkan dengan `headRefOid` (cara PR Monitor). Beda → **Ada update** (`new_commits` = commit setelah commit yang direview; force push → pakai waktu review). Sama + CHANGES_REQUESTED → **Menunggu author**. Sisanya tidak masuk antrean.

Refresh: `POST /pr-queue/refresh` (tombol ↻), otomatis dari dashboard bila snapshot > 2 menit (saat dibuka/fokus, cek tiap menit), dan penjadwal tiap 15 menit di jam sync. Notifikasi PR baru tidak dibuat — sudah ditangani aplikasi PR Monitor.

### 6.1c Todo beberapa hari
`date` = tanggal mulai. Hari terakhir rentang (`span_end`, fungsi SQL `activity_span_end`) = `end_date` bila diisi; yang `done` → tanggal `completed_at`; yang `in_progress`/`blocked` → minimal hari ini; `todo` belum mulai → hari itu saja; selalu ≥ tanggal progres terakhir. `span_days` = jumlah hari kerja.
- Filter periode kegiatan memakai **irisan** rentang (`span_end >= from AND date <= to`).
- Timeline: tampil di setiap hari kerja dalam rentang (+ hari mulai/akhir/hari ber-progres walau akhir pekan), dengan `span_day` dan progres hari itu.
- Statistik & laporan: dihitung **sekali** per periode, di hari mulai (atau awal periode bila mulai sebelumnya), dengan keterangan "3 hari (24–26 Nov)".

### 6.2 Catat cepat (B2)
Pengenal berbasis aturan (bukan AI), di backend:
`#token` → project (cocokkan nama/alias, tak peka huruf besar), `@token` → kategori, `45m`/`1j`/`1.5h` → durasi, `09:00-10:30` → jam, `hari ini`/`kemarin`/nama hari/`12/11` → tanggal (hari lewat terdekat), `!todo` → status Todo, sisanya → judul. `POST /quick/parse` mengembalikan field + bagian teks yang dikenali untuk disorot di preview.

### 6.3 Statistik & ringkasan naratif (E1, F1)
- KPI dihitung di SQL per periode + periode sebelumnya (untuk ▲/▼).
- Ringkasan naratif = template Go dengan aturan: total & perubahan, 2 project terbesar, jumlah revisi + yang belum approve, highlight keputusan/analisa/insiden. Versi manajemen menyembunyikan rasio langsung approve dan statistik per orang.

### 6.4 Laporan (F1)
Satu struktur data laporan → empat format:
- **md**: Markdown (salin/unduh).
- **html**: tampilan cetak (A4, siap Save as PDF dari browser).
- **html presentasi**: satu file mandiri berbentuk slide (CSS & grafik SVG inline, tanpa internet), tema Luminous, navigasi ← →.
- **xlsx**: sheet Ringkasan, Kegiatan, PR, Keputusan.

### 6.5 Penjadwal internal
| Job | Kapan |
|---|---|
| Sync GitHub | tiap 2 jam, Sen–Jum 08–19 |
| Antrean review PR | tiap 15 menit, Sen–Jum 08–19 (dashboard: saat dibuka bila > 2 menit) |
| Backup `pg_dump` + rotasi 30 hari | 03:00, atau saat start bila backup hari ini belum ada |
| Pengingat sore (A4) | default 16:30 hari kerja, bila belum ada kegiatan non-PR hari ini |
| Buat sprint berikutnya | harian 00:05 |
| Bersihkan sampah > 30 hari | harian |

### 6.6 Menjalankan sebagai service (A1)
- `catatanku install` → salin binary ke `~/Konnco/catatanku/bin/`, tulis plist launchd (RunAtLoad + KeepAlive), log ke `~/Library/Logs/catatanku.log`.
- Saat start: tunggu PostgreSQL siap (retry), jalankan migrasi, lalu buka port `127.0.0.1:7777`.
- Konfigurasi lewat env/plist: `DATABASE_URL=postgres:///catatanku?host=/tmp`, `PORT=7777`, `BACKUP_DIR`, `TZ=Asia/Jakarta`.

### 6.7 Catatan
Halaman bersarang (pohon `parent_id`) dengan isi editor blok. Semua lewat API `tag: catatan`; web dan Claude memakai endpoint yang sama.

**Isi.** Ada tiga salinan: `content` (JSON blok), `content_md` (Markdown), `content_text` (teks polos, dasar pencarian & `snippet` ≤140 karakter dipotong di batas kata).
- Web mengirim `content` + `content_md` + `content_text` sekaligus (ketiganya wajib bersama; kurang satu → 400). `content_text` tanpa `content` ditolak.
- API/Claude cukup mengirim `content_md`: server mengosongkan `content` (NULL) dan membuat `content_text` lewat `notes.MarkdownToText` (buang `#`, penanda daftar/checkbox, `**`/`_`/backtick, `[teks](url)` → `teks`, gambar dihapus, isi blok kode dipertahankan).
- Judul di-`TrimSpace`, boleh kosong. `icon: ""` menghapus ikon; di PATCH, `project_id: null` mengosongkan project sedangkan field yang tidak dikirim tidak diubah (tipe `NullableInt64`).

**Lampiran Markdown.** Kolom `md_appendix` menyimpan tambahan lewat `POST /notes/{id}/append`; endpoint itu mengunci baris, menambah teks ke akhir `content_md` dan `md_appendix`, menghitung ulang `content_text`, menyinkronkan `note_refs`, lalu menaikkan versi. Blok JSON yang sudah ada tidak berubah. Selama appendix berisi teks, setiap PATCH isi tanpa `merge_appendix: true` menyimpan isi klien diikuti appendix dan menghitung ulang teks pencarian. PATCH dengan `merge_appendix: true` harus membawa blok, Markdown, dan teks klien; di dalam transaksi versi dicek dan appendix dikosongkan bersama pembaruan isi. Konflik 409 tidak mengubah appendix.

**Project catatan.** `GET /notes?project_id=<id>` hanya menampilkan catatan yang terkait project tersebut serta leluhur yang diperlukan untuk jalur pohon. Saat membuat subhalaman, project diwarisi dari induknya.

**Versi.** `PATCH` wajib membawa `version` yang sama dengan versi tersimpan, kalau tidak → **409** (`Catatan sudah berubah`, detail menyebut versi sekarang). UPDATE-nya sendiri bersyarat `WHERE version = $n`, jadi atomik. Perubahan PATCH berisi field isi menaikkan `version` 1 dan `updated_at = now()`; `move` **tidak** (versi hanya menjaga isi & judul, supaya editor yang terbuka tidak mendapat 409 palsu setelah halamannya dipindah); PATCH tanpa field isi apa pun mengembalikan catatan apa adanya tanpa naik versi. Hapus/pulihkan tidak mengubah versi.

**Posisi & pindah.** `position` = nilai tengah antara dua tetangga (paling akhir = terakhir + 1, paling awal = pertama − 1). Bila jarak tetangga < 1e-9, saudara dinomori ulang 1, 2, 3, … dalam transaksi yang sama (`notes.PositionAt`/`Renumbered`). `POST /notes/{id}/move` menerima `parent_id` (null = akar) dan salah satu `before_id`/`after_id` (harus saudara di induk tujuan; tanpa keduanya = paling akhir); memindah ke dirinya sendiri atau turunannya → 400 (`notes.CreatesCycle`). Hasilnya pohon lengkap terbaru (`GET /notes` = semua catatan aktif tanpa isi, urut `parent_id, position`, dengan `has_children`).

**Sampah subpohon.** `DELETE` memberi seluruh subpohon aktif `deleted_at` yang sama (satu statement, `now()`). `GET /trash` hanya menampilkan **akar** subpohon (catatan yang induknya tidak ikut terhapus pada `deleted_at` yang sama) dengan `children` = jumlah turunan yang ikut terhapus dan `icon` = emoji halaman. Pulihkan (`POST /notes/{id}/restore`) memulihkan catatan itu + turunan ber-`deleted_at` sama; bila induknya masih di sampah, ia jadi akar di posisi paling akhir. Purge (manual `DELETE /trash/note/{id}` atau otomatis 30 hari) hanya menerima akar subpohon (id turunan → 404) dan menghapus permanen seluruh subpohonnya; catatan lain yang dihapus di waktu berbeda tapi masih menunjuk ke subpohon itu dijadikan akar lebih dulu (menjaga FK).

**Pencarian.** `GET /search` menyertakan `kind: note`: semua kata harus cocok di `title || content_text`; `date` = `updated_at::date`; `subtitle` = jalur leluhur ("Proyek › Wawawa") atau "Catatan" untuk akar. Catatan tanpa judul tampil sebagai "Tanpa judul".

**Rujukan.** Markdown memakai `catatanku://jenis/id`. `note_refs` diperbarui dalam transaksi penulisan, sehingga tautan balik mengikuti isi terbaru. Saran mention membatasi hingga lima hasil per jenis.

**Lampiran.** `POST /uploads` menerima file hingga 25 MB dan menyimpan metadata serta objek lokal dengan ID SHA-256. `notes.cover` menyimpan preset atau ID gambar beserta posisi vertikal. Backup menyalin objek ke folder `uploads`. Pembersih menjaga objek yang masih muncul di catatan aktif, Sampah, appendix, atau riwayat versi.

**Template dan favorit.** `GET /notes/templates` menampilkan template terpisah dari pohon utama. `POST /notes` dengan `template_id` mengganti variabel di judul dan isi. Perubahan urutan favorit dan pencatatan waktu buka mempertahankan versi isi.

**Riwayat versi.** `note_versions` menyimpan keadaan sebelum edit berkala, tulisan API, timpa konflik, dan pemulihan. Pemulihan memakai versi catatan aktif untuk deteksi konflik dan mengembalikan header `X-Undo-Version-Id`. Penjadwal menyimpan versi selama tujuh hari, mengurangi versi lama per hari, dan selalu mempertahankan 20 versi terbaru yang ada.

## 7. Migrasi dari Excel (H3)
`catatanku import-xlsx arsip/work_logs_adi.xlsx`:
1. Backup DB dulu.
2. Master: project, kategori → tabel master; pemetaan repo dari URL PR.
3. Log baris non-`PR Review` → `activities` (link ClickUp → `links`); baris `PR Review` dilewati (diturunkan dari PR).
4. Detail PR → `pull_requests`, lalu **sync GitHub ulang sejak 5 Okt** untuk melengkapi commit, file berubah, dan riwayat review.
5. Laporan cocok-silang: jumlah kegiatan & PR per hari di Excel vs DB harus sama.

## 8. Pengujian
- Go unit test: `quickparse`, perhitungan sprint (termasuk geser), pemetaan hasil/ronde review (fixture JSON GraphQL), ringkasan naratif.
- Integration test terhadap `<DB dev>_test` (`make test`; dibuat oleh `scripts/dev-db.sh`, migrasi dijalankan oleh tes).
- Frontend: Vitest untuk util; uji asap manual di browser per milestone.

## 9. Tahapan pengerjaan
| Tahap | Isi | Selesai bila |
|---|---|---|
| M1 Fondasi | repo git, skeleton Go + Vite, OpenAPI awal, migrasi, master data, sprint, import Excel, launchd, backup | data Excel terlihat lewat API, app jalan otomatis setelah login |
| M2 Pencatatan & PR | kegiatan, catat cepat, todo, keputusan, orang, sync GitHub lengkap | bisa mencatat dari web & curl; PR terisi commit/file |
| M3 Tampilan | dashboard (Luminous/Aurora), timeline, halaman PR, pencarian ⌘K, sampah | semua layar di mockup berfungsi dengan data nyata |
| M4 Laporan & integrasi | laporan md/cetak/xlsx/html presentasi, pengingat sore, skill Claude & AGENTS.md ke API | "buatkan laporan sprint 13" & "catat X" jalan lewat API |

## 10. Keputusan kecil yang saya ambil (bisa diubah)
- Port **7777**, hanya `127.0.0.1`, tanpa token.
- Kode aplikasi tinggal di folder `catatanku` ini (di-init sebagai repo git). Sejak M4 Excel lama ada di `arsip/` (tidak di-commit) dan skill memakai API.
- `make dev` memakai port 7778 untuk API agar tidak bentrok dengan layanan di 7777, dan **salinan** database (`catatanku_dev`) dengan scheduler mati (`CATATANKU_SCHEDULER=off`), supaya migrasi branch & data uji tidak pernah menyentuh data asli.
- `terminal-notifier` di-install lewat Homebrew untuk notifikasi yang bisa diklik.
- Laporan HTML presentasi dibuat di backend (bukan di browser) supaya Claude juga bisa memintanya lewat API.
