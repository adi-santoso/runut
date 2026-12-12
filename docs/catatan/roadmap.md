# Roadmap fitur Catatan (gaya Notion) — tingkat 1–3

Status: **implementasi 1A–3C selesai di branch `catatan-3c`**. Tahap 1A sudah masuk `main`. Tahap 1B–3C diuji bersama di database dev dan siap untuk review sebelum pemasangan. Prompt dan laporan tiap tahap tersedia di `docs/catatan/`. Konteks umum proyek: `docs/konteks-ai.md`.

## Tujuan

Mengganti Mac Notes untuk catatan kerja: halaman bersarang dengan editor blok yang terasa seperti Notion (slash menu,
drag blok, checklist, toggle, kode, tabel), terhubung ke data catatanku (project, orang, PR, kegiatan, keputusan),
bisa dibaca/ditulis Claude lewat API, dan **tampil sebagus & semulus mungkin**.

## Keputusan yang sudah diambil

| Topik | Keputusan |
|---|---|
| Menu | Satu menu **Catatan** di sidebar (setelah "Keputusan Teknis"). Di dalamnya: pohon halaman + editor. |
| Editor | **BlockNote** (`@blocknote/core`, `@blocknote/react`, UI `@blocknote/mantine`), dimuat *lazy* hanya di halaman Catatan. |
| Isi | Disimpan sebagai **JSON blok BlockNote** + salinan **Markdown** (untuk API/Claude/ekspor) + **teks polos** (pencarian). |
| Relasi | Catatan **berdiri sendiri** (tidak tampil di timeline/laporan). Terhubung lewat `@mention`; properti project opsional. |
| Impor Mac Notes | **Tidak.** Mulai baru; salin manual bila perlu. |
| Gambar/file | **Tingkat 3.** Tingkat 1–2 tanpa upload (blok gambar dari URL boleh tetap ada). |
| Database ala Notion | **Tidak** (tabel berproperti/board/kalender di luar cakupan). |
| Pohon & drag | `@atlaskit/pragmatic-drag-and-drop` (+ `…-hitbox` untuk instruksi pohon: sebelum/sesudah/jadi anak). |
| Ikon halaman | Emoji; pemilih ringan (`frimousse` atau setara — sebutkan alasan bila lain). |

## Model data (berlaku untuk semua tahap)

```sql
notes (
  id           bigint identity PK,
  parent_id    bigint NULL REFERENCES notes(id),      -- NULL = akar
  position     double precision NOT NULL,             -- urutan di antara saudara (nilai tengah saat dipindah)
  title        text NOT NULL DEFAULT '',
  icon         text NULL,                             -- emoji
  content      jsonb NULL,                            -- blok BlockNote; NULL bila isi hanya dari Markdown (tulisan API)
  content_md   text NOT NULL DEFAULT '',              -- Markdown (lossy) — selalu terisi
  content_text text NOT NULL DEFAULT '',              -- teks polos untuk pencarian
  project_id   bigint NULL REFERENCES projects(id),
  version      int NOT NULL DEFAULT 1,                -- optimistic concurrency, naik tiap simpan
  source       entry_source NOT NULL DEFAULT 'api',
  created_at, updated_at timestamptz, deleted_at timestamptz NULL
)
```

Aturan isi:
- **Web** menyimpan `content` (JSON) + `content_md` (`editor.blocksToMarkdownLossy`) + `content_text`, semua dibuat di klien.
- **API/Claude** cukup mengirim `content_md`; server mengosongkan `content` (NULL) dan membuat `content_text` dari
  Markdown (fungsi Go ber-tes). Saat web membuka catatan dengan `content` NULL, Markdown diubah ke blok
  (`tryParseMarkdownToBlocks`) dan disimpan sebagai JSON pada perubahan berikutnya.
- **Simpan = `PATCH` dengan `version`**. Versi tidak cocok → `409` (catatan diubah di tempat lain, mis. oleh Claude);
  klien menampilkan pilihan "Muat versi terbaru" / "Timpa dengan versiku" tanpa kehilangan ketikan.
- **Hapus** memindahkan satu subpohon ke sampah (semua turunan mendapat `deleted_at` yang sama). Pulihkan memulihkan
  subpohon itu; bila induknya masih di sampah, catatan dipulihkan ke akar. Purge menghapus subpohon permanen.
- Memindah ke dalam turunannya sendiri ditolak (400).

Tambahan per tingkat: `note_refs` (tingkat 2, tautan mention), `uploads` (3A), `notes.pinned_at` & template (3B),
`note_versions` (3C) — rinciannya di prompt masing-masing.

## Tahapan

| Tahap | Branch | Isi | Bergantung | Perkiraan |
|---|---|---|---|---|
| **1A** | `catatan-1a` | Backend: migrasi `notes`, query, API CRUD/pohon/pindah, sampah, pencarian, tes | — | 1 sesi |
| **1B** | `catatan-1b` | Kerangka UI: menu, rute, pohon halaman (buka/tutup, tambah, ganti nama, drag), header halaman (ikon, judul, breadcrumb), beranda Catatan | 1A | 1 sesi |
| **1C** | `catatan-1c` | Editor BlockNote: tema sesuai aplikasi, autosave + status, konflik 409, Markdown, performa | 1B | 1–1,5 sesi |
| **1D** | `catatan-1d` | Integrasi & poles tingkat 1: ⌘/ cari catatan, halaman Sampah, ekspor .md, pintasan, skill Claude, dokumentasi | 1C | 0,5–1 sesi |
| **2A** | `catatan-2a` | `@mention` project/orang/PR/kegiatan/keputusan/catatan + `[[` tautan halaman, chip & kartu pratinjau, `note_refs`, "Catatan terkait" & backlink | 1D | 1–1,5 sesi |
| **2B** | `catatan-2b` | Checklist → todo (chip status hidup), properti project + filter, API tambah-isi untuk Claude, skill | 2A | 1 sesi |
| **3A** | `catatan-3a` | Upload gambar/file: tempel screenshot, seret file, ubah ukuran, sampul halaman, penyimpanan lokal + backup + bersih-bersih | 2B | 1 sesi |
| **3B** | `catatan-3b` | Template (notulen, 1:1, RFC, insiden, harian) dengan variabel, favorit/pin, terakhir dibuka | 3A | 1 sesi |
| **3C** | `catatan-3c` | Riwayat versi: snapshot otomatis, pratinjau, pulihkan | 3B | 1 sesi |

Prompt: `prompts/1a-backend.md`, `1b-kerangka-ui.md`, `1c-editor.md`, `1d-integrasi.md`, `2a-mention.md`,
`2b-todo-claude.md`, `3a-gambar-file.md`, `3b-template-favorit.md`, `3c-riwayat-versi.md`.

Setiap branch dibuat dari `main` **setelah** tahap sebelumnya digabung. Jangan mengerjakan dua tahap paralel.

## Alur kerja delegasi

Claude bertindak sebagai **orkestrator**: memecah tahap, mendelegasikan ke agen (model dipilih per tahap), mereview,
memperbaiki atau mengembalikan temuan, lalu menggabungkan.

1. Orkestrator menjalankan agen pelaksana di **git worktree sendiri** dengan isi `docs/catatan/prompts/<tahap>.md`
   (bisa dipecah jadi bagian backend/frontend) ditambah nama, port, dan branch dari tabel di bawah.
2. Agen pertama-tama menjalankan `make dev-setup …` (salinan DB, `.dev/env`), lalu bekerja di branch tahap itu,
   commit, menulis laporan serah terima, **tidak** merge/push/`make install`, dan tidak menyentuh DB `catatanku`.
3. Orkestrator mereview branch (diff terhadap `main`, `make gen` ulang tanpa diff, `make test`, `tsc`, `build`,
   mencoba UI di salinan DB-nya sendiri).
4. Temuan kecil diperbaiki langsung, temuan besar dikembalikan ke agen yang sama; lalu digabung ke `main`
   (`--ff-only`, atau merge biasa bila dua jalur paralel harus disatukan — konflik `openapi.yaml` diselesaikan lalu
   `make gen` ulang). Salinan DB tahap itu dihapus (`scripts/dev-db.sh drop catatanku_dev_<nama>`).
5. `make install` (migrasi ke data asli + ganti layanan :7777) hanya **setelah user setuju**, di akhir tiap tingkat.
6. Keputusan baru dicatat di §Log keputusan di bawah.

### Jalur paralel & port

Backend dikerjakan satu tahap di depan frontend; frontend tetap berurutan (semua menyentuh editor/header yang sama).
Nomor migrasi tetap seperti prompt (`00004`…`00009`), jadi dua jalur tidak bentrok nomor.

| Jalur | Isi | `API_PORT` / `WEB_PORT` | DB (`NAMA`) |
|---|---|---|---|
| review (checkout utama) | orkestrator mencoba hasil gabungan | 7778 / 5173 | `catatanku_dev` |
| frontend | 1B, 1C, 1D, 2A-fe, 2B-fe, 3A-fe, 3B-fe, 3C-fe | 7781 / 5181 | `catatanku_dev_<tahap>` |
| backend | 1A, 2A-be, 3A-be, 2B-be, 3B-be, 3C-be | 7782 / 5182 | `catatanku_dev_<tahap>` |

Port `:5173`/`:7778` yang disebut di prompt berarti port worktree masing-masing (`.dev/env`).

## Serah terima (wajib di akhir setiap tahap)

Buat `docs/catatan/laporan/<tahap>.md` dan commit bersama kodenya:

```markdown
# Laporan <tahap>
## Ringkasan            — 3–6 poin apa yang dibangun
## Perubahan            — daftar file penting + alasan singkat (spec, migrasi, handler, komponen)
## Dependensi baru      — nama@versi, ukuran (gzip) & alasan; atau "tidak ada"
## Cara mencoba         — langkah manual di port web worktree untuk memeriksa setiap kriteria
## Hasil verifikasi     — keluaran ringkas make test / tsc / build; apa yang dicek di tema terang/gelap/reduced motion
## Menyimpang dari prompt — apa & kenapa (atau "tidak ada")
## Belum selesai / risiko — jujur; termasuk bug yang diketahui
## Data uji             — apa yang dibuat & sudah dihapus
```

## Kriteria umum (semua tahap)

- `make gen` bersih (tidak ada diff tersisa setelah dijalankan ulang), `make test`, `npx tsc -b --noEmit`,
  `npm run build` lolos.
- Tidak ada error/warning baru di console browser.
- Standar kehalusan & tema di `docs/konteks-ai.md` §6 terpenuhi.
- Bundle halaman lain tidak membengkak: editor & dependensi catatan hanya di chunk yang dimuat *lazy*.
- Dokumentasi terdampak diperbarui.

## Log keputusan

| Tanggal | Tahap | Keputusan |
|---|---|---|
| 2026-12-01 | — | Roadmap dibuat; keputusan awal seperti tabel di atas. |
| 2026-12-06 | 1A | Enum `kind` di path `DELETE /trash/{kind}/{id}` ikut ditambah `note`; purge hanya menerima akar subpohon. |
| 2026-12-06 | 1D | Istilah dirapikan: kegiatan / keterangan / Catatan (glosarium `konteks-ai.md` §1); pintasan diuji di Chrome & Safari. |
| 2026-12-06 | 2A | Tanpa kolom alias project: saran mention mencocokkan nama project + `project_repos.pattern`, orang lewat nama + `github_login`. |
| 2026-12-06 | 2B | Link todo dari catatan relatif (`/catatan/<id>`), dibuka di tab yang sama, ditulis absolut di ekspor laporan. Invarian: selama `md_appendix` ada, `content_md` = isi klien + appendix (termasuk saat "Timpa"). |
| 2026-12-06 | 1A | `move` tidak menaikkan `version`/`updated_at` (review 1A): versi hanya menjaga isi & judul, mencegah 409 palsu di editor yang terbuka. |
| 2026-12-06 | 3B | Template bawaan ditandai `builtin_key`; Down migrasi hanya menghapus template bawaan. |
