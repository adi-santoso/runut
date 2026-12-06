# Konteks untuk AI yang mengubah kode catatanku

Dokumen ini untuk AI (Claude, Codex, Gemini, Cursor, dll.) yang diminta **mengubah kode** aplikasi. Untuk
**mencatat/membaca data kerja** lewat API, ikuti `AGENTS.md` dan `.claude/skills/tracker-aktivitas/SKILL.md`.

Baca sampai habis sebelum menyentuh kode. Bila ada yang bertentangan dengan prompt tugas, tanyakan ke user, jangan menebak.

---

## 1. Produk

**catatanku** adalah log kerja pribadi seorang tech lead: review PR (ditarik dari GitHub), kegiatan & todo, keputusan
teknis, laporan sprint/bulan, dan (sedang dibangun) **Catatan** gaya Notion. Satu pengguna, berjalan lokal di Mac:

- Layanan launchd `com.catatanku` di `http://127.0.0.1:7777` (binary Go yang meng-embed web React).
- PostgreSQL 18 lokal: `postgres:///catatanku?host=/tmp`, zona waktu **Asia/Jakarta (WIB)**.
- Bahasa UI, data, pesan error, komentar kode, dan pesan commit: **Indonesia**. Nama identifier kode: Inggris.
- Pengguna sangat peduli tampilan: **semua interaksi harus halus** (lihat §6) dan rapi di tema terang/gelap.

**Glosarium** (istilah "catatan" dipakai untuk beberapa hal — jangan tertukar):

| Istilah | Arti | Di kode |
|---|---|---|
| **Kegiatan** | satu entri log kerja non-PR (termasuk todo); perintah user "catat …" membuat ini | `activities` |
| **Keterangan** | kolom teks Markdown pada kegiatan (di UI lama kadang disebut "catatan") | `activities.notes` |
| **Catatan** | fitur halaman bersarang gaya Notion (roadmap `docs/catatan/`); "buat catatan …" | `notes` |

## 2. Aturan yang tidak boleh dilanggar

1. **Data hanya lewat API** `/api/v1`. Jangan pernah INSERT/UPDATE/DELETE langsung ke database untuk data user
   (termasuk saat menguji). Migrasi skema lewat goose (`internal/store/migrations`) boleh.
2. **API-first**: kontrak ada di `api/openapi.yaml`. Ubah spec → `make gen` → implementasi. Jangan edit file
   turunan: `internal/api/api.gen.go`, `internal/store/*.gen.go`, `web/src/api/schema.gen.ts`.
3. **Jangan pakai Python** untuk apa pun (skrip, format JSON, tes). Pakai Go, Node, shell, `jq`.
4. **Jangan `make install`, jangan merge ke `main`, jangan push** (repo tidak punya remote). Kerjakan di branch yang
   disebut prompt; user (dan reviewer) yang menggabungkan & memasang layanan.
5. Layanan di :7777 memakai **data asli** user (database `catatanku`) — jangan pernah menjalankan server, migrasi,
   atau tes terhadapnya (jangan `go run ./cmd/catatanku serve` tanpa env, jangan `go test ./...` polos). Mode dev
   selalu memakai **salinan**:
   - Sekali per worktree: `make dev-setup NAMA=<tahap> API_PORT=<port> WEB_PORT=<port>` → database
     `catatanku_dev_<tahap>` (salinan data asli) + `catatanku_dev_<tahap>_test` (kosong), file `.dev/env`, dan
     `npm ci` bila `web/node_modules` belum ada. Port dan nama diberikan di prompt tugas.
   - Lalu `make dev` (API + Vite di port tadi; scheduler mati, backup/upload di `.dev/`) dan `make test`.
   - Data uji tetap diberi awalan judul `[UJI]` dan dibuat lewat API; hapus di akhir. Butuh mulai bersih:
     `make dev-db-reset`.
6. Setiap migrasi punya bagian `-- +goose Down` yang benar (reviewer mungkin perlu mundur).
7. Jangan menambah dependensi besar tanpa alasan tertulis di laporan; untuk web, cek kompatibilitas React 19 + Vite 8 +
   Tailwind 4.
8. Kode dengan logika (parser, aturan tanggal, konversi) wajib punya tes Go; frontend minimal lolos `tsc` dan `build`.

## 3. Teknologi & struktur

| Lapisan | Teknologi |
|---|---|
| Backend | Go 1.27, chi, **oapi-codegen strict server** (`internal/api/oapi.yaml`), **sqlc** + pgx/v5, goose (migrasi di-embed, jalan saat `serve`) |
| Web | React 19, Vite 8, TypeScript 6, Tailwind 4 (lightningcss), TanStack Query 5, react-router 8, openapi-fetch, lucide-react, font Geist |
| Lain | launchd, pg_dump (backup harian 03:00), terminal-notifier |

```
cmd/catatanku/main.go        perintah serve/install/status/backup/import-xlsx; merangkai Server & Scheduler
internal/api/                handler (records.go kegiatan/keputusan/PR, views.go timeline/pencarian/sampah,
                             stats.go, report*.go + reporttpl/, prqueue.go, convert.go store→API, errors.go)
internal/store/              queries/*.sql (sumber sqlc), migrations/*.sql, *.gen.go
internal/github, prsync, prqueue, scheduler, reminder, backup, trash, sprint, quickparse, importer
internal/httpserver/router.go /api/v1 + /api/openapi.json + /api/docs + SPA
api/openapi.yaml             kontrak API (sumber kebenaran)
web/src/
  api/client.ts              openapi-fetch `api` + `unwrap()` + alias tipe dari schema.gen.ts
  api/hooks.ts               hook TanStack Query/mutasi
  components/                Layout (sidebar, tema), ui.tsx (Button, Dialog, Field, inputCls…), Segmented, Collapse,
                             CountUp, capture.tsx (semua dialog pencatatan + ⌘K/⌘/), QuickCapture, ActivityForm, …
  pages/                     Home, Timeline, PullRequests, Decisions, Todo, Reports, Settings, Trash
  lib.ts                     format tanggal (id-ID), todayISO, ago, spanText, setTheme, …
  period.tsx                 pemilih periode sprint/bulan/kustom + useParam
  index.css                  token tema, utilitas card, sistem motion
docs/                        fitur.md, rancangan-teknis.md, konteks-ai.md (ini), catatan/ (roadmap fitur Catatan)
```

Perintah:

```bash
make gen      # sqlc generate → oapi-codegen → openapi-typescript
make dev-setup NAMA=1a API_PORT=7781 WEB_PORT=5181   # sekali per worktree (lihat §2.5)
make dev      # API + Vite di port .dev/env (default :7778/:5173, DB catatanku_dev), hot reload
make test     # tes Go terhadap <DB dev>_test — jangan go test ./... polos
cd web && npx tsc -b --noEmit       # cek tipe
cd web && npm run build             # build produksi (wajib lolos sebelum selesai)
```

## 4. Konvensi backend

- **Handler** = method `*Server` yang memenuhi `StrictServerInterface`; nama & tipe request/response berasal dari
  `operationId` di spec. Respons sukses memakai tipe `XxxNNNJSONResponse`.
- **Error**: kembalikan `badRequest("pesan Indonesia")`, `NotFound("…")`, atau `&httpError{status, title, detail}`;
  `pgx.ErrNoRows` otomatis jadi 404. Semua error keluar sebagai `application/problem+json`.
- **Transaksi**: `s.inTx(ctx, func(q *store.Queries) error { … })`; tanpa transaksi `s.q()`.
- **Tanggal**: kolom `date` dipetakan ke `time.Time` UTC tengah malam; "hari ini" = `s.today()` (WIB → tanggal UTC).
  Jangan campur zona waktu saat membandingkan/menjadikan kunci map. `timestamptz` → `time.Time`.
- **Soft delete**: kolom `deleted_at`; `DELETE` memindah ke sampah, `POST …/restore` memulihkan, purge permanen lewat
  `internal/trash` (otomatis setelah 30 hari). Daftar sampah = query `ListTrash` (UNION per jenis).
- **Pencarian global** = query `Search` di `internal/store/queries/views.sql` (UNION per jenis, `ILIKE ALL` pola kata).
- Kolom `source` (`entry_source`: web/api/claude/import) diisi pada setiap tulisan.
- Konversi baris sqlc → tipe API ada di `convert.go`. Daftar kosong dikirim sebagai `[]`, bukan `null`.
- Logika berkala (sync, antrean PR, backup, sampah) ada di `internal/scheduler`.

## 5. Konvensi frontend

- Data: `unwrap(api.GET('/path', { params }))` di dalam `useQuery`/`useMutation` (lihat `api/hooks.ts`). Tipe diambil
  dari `Schemas['Nama']` di `api/client.ts`.
- `useInvalidate()` membatalkan **semua** query — cocok untuk aksi jarang (simpan form). **Jangan** dipakai untuk
  aksi yang sering (autosave, ketik): gunakan `queryClient.setQueryData` pada key yang tepat.
- Komponen yang sudah ada dan wajib dipakai ulang sebelum membuat yang baru:
  - `ui.tsx`: `Button` (primary/secondary/danger/ghost), `Dialog` (modal `<dialog>` dengan animasi masuk/keluar),
    `Field`, `inputCls`/`inputBase`, `ErrorText`.
  - `Segmented` (tab/segmented dengan indikator bergeser), `Collapse` (accordion grid 0fr→1fr), `CountUp`.
  - `capture.tsx` → `useCapture()`: `openQuick`, `openPr(id)`, `openActivity({editing})`, `openDecision(d)`.
- Navigasi: `NavLink` dengan `viewTransition`; area konten dibungkus `.page-vt` (crossfade antarhalaman).
- Ikon: `lucide-react`, ukuran `h-4 w-4` (teks) / `h-3.5 w-3.5` (tombol kecil).
- Gaya kelas: Tailwind dengan token warna aplikasi (§6). Jangan hardcode warna hex/rgb di komponen.
- Pintasan global (di `capture.tsx`): **⌘K** catat cepat, **⌘/** cari.

## 6. Sistem desain & motion

**Token warna** (didefinisikan di `index.css`, otomatis berganti untuk tema `light`/`dark`/`system`):
`bg`, `surface`, `sunken`, `line`, `ink`, `muted`, `faint`, `accent`, `accent-ink`, `accent2`, `ok`, `warn`, `bad` →
dipakai sebagai `bg-surface`, `text-muted`, `border-line`, `bg-accent/10`, dst. Tema gelap memakai permukaan semi
transparan + blur (`--surface-a`, `--blur`). Utilitas `card` = permukaan standar (radius 18px, bayangan, blur).
Atribut tema ada di `<html data-theme="light|dark|system">`; untuk library pihak ketiga, petakan tema dari atribut ini
(ingat `system` mengikuti `prefers-color-scheme`).

**Motion** — satu bahasa gerak untuk seluruh aplikasi:

| Token | Nilai | Pakai untuk |
|---|---|---|
| `--ease` | `cubic-bezier(.2,0,0,1)` | hampir semua gerakan masuk/berubah |
| `--ease-out` | `cubic-bezier(.3,0,.8,.15)` | elemen yang keluar |
| `--dur-fast` / `--dur` / `--dur-slow` | 150 / 220 / 420 ms | hover & tekan / panel & dialog / grafik & angka |

Utilitas siap pakai: `animate-enter` (muncul + naik 6px; pasang dengan `key` agar terpicu ulang), `animate-fade`,
`slide-indicator`, `bar-x`/`bar-y`, `.collapse-grid`, dialog `.modal`, View Transitions halaman & tema.

Standar kehalusan (dipakai reviewer):
- Tidak ada lompatan tata letak: skeleton seukuran isi akhir, tinggi tidak meloncat saat data datang.
- Hanya animasikan `transform`/`opacity` (atau grid-rows lewat `.collapse-grid`); 60 fps, tanpa jank saat mengetik.
- Setiap perubahan status terlihat (hover, aktif, fokus keyboard `focus-visible`, menyimpan/tersimpan).
- Optimistic update untuk aksi yang sering; error ditampilkan tanpa menghilangkan isi yang sedang ditulis.
- Hormati `prefers-reduced-motion` (sudah ada blok global di `index.css`; jangan menimpanya dengan `!important`).
- Cek di tema terang, gelap, dan system; lebar layar 1280px dan ~900px.

## 7. Cara kerja yang diharapkan

1. Baca file yang relevan dulu; ikuti pola yang ada (jangan membuat pola paralel).
2. Spec → `make gen` → backend + tes → frontend → `tsc` + `build` → coba di `make dev` (UI di port `WEB_PORT`).
3. Commit kecil-kecil di branch tugas, pesan commit bahasa Indonesia yang menjelaskan *apa & kenapa*.
4. Perbarui dokumentasi yang terdampak: `docs/rancangan-teknis.md` (skema/API/logika), `docs/fitur.md`,
   `README.md` bila perlu, skill `tracker-aktivitas` bila ada endpoint yang berguna untuk AI.
5. Tulis laporan serah terima (format di `docs/catatan/roadmap.md` §Serah terima) supaya bisa direview.
