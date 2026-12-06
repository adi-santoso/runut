# Prompt tahap 2B — Checklist → todo, properti project, API tambah-isi untuk Claude

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md`, semua
laporan di `docs/catatan/laporan/`, kode mention (2A), `internal/api/records.go` (pembuatan kegiatan & aturan status),
`.claude/skills/tracker-aktivitas/SKILL.md`.

Mulai dengan: `git switch main && git switch -c catatan-2b`

## Tujuan
Catatan menjadi tempat kerja: butir checklist bisa diangkat menjadi **todo** catatanku yang statusnya hidup di dalam
catatan, catatan bisa dikaitkan ke project, dan Claude bisa **menambah isi** catatan tanpa merusak format.

## 1. Checklist → todo
- Pada blok checklist: aksi **"Jadikan todo"** (di toolbar format saat blok dipilih dan di menu side `⋮⋮`), plus
  slash command `/todo` yang langsung membuat todo baru dari teks yang diketik.
- Aksi memanggil `POST /activities` dengan: `status: "todo"`, `title` = teks blok, `date` = hari ini, kategori default
  ("Lainnya" — gunakan logika yang sama dengan form), `project_id` = project catatan bila ada, `notes`:
  "Dari catatan: <judul>", `links`: `[{url: "/catatan/<id>", label: "Catatan: <judul>"}]`, `source: "web"`.
- **Tautan internal** (url diawali `/`, bukan `//`): saat ini semua link kegiatan/keputusan dirender sebagai
  `<a target="_blank">` (`ActivityList.tsx`, dll.). Ubah supaya tautan internal memakai navigasi router di tab yang
  sama (tutup dialog bila perlu); tautan eksternal tetap tab baru. Di ekspor laporan (md/html/slides/xlsx),
  tautan internal ditulis absolut dengan basis `http://localhost:7777`. Tambahkan fungsi kecil
  `isInternalLink` (TS) dan padanannya di Go (dengan tes).
- Blok diganti menjadi checklist yang isinya **chip mention kegiatan** (`catatanku://activity/<id>`); kotak centang
  blok itu tersinkron dua arah dengan status todo: dicentang → `POST /activities/{id}/complete`; dibuka lagi →
  ubah status ke `todo` (GET lalu PUT objek lengkap, sesuai aturan API). Status dari tempat lain (halaman Todo,
  dashboard) tercermin saat catatan dibuka/fokus kembali.
- Animasi: chip "lahir" dengan transisi halus (bukan lompatan), centang memakai transisi coret yang sama dengan 1C.
- Gagal membuat todo → blok tidak berubah, toast error.

## 2. Properti project
- Di header halaman: pil "Project" (kosong = "Tambah project") → pemilih dengan pencarian dari `meta.projects`;
  PATCH `project_id`. Subhalaman baru mewarisi project induk.
- Panel pohon: filter project di atas pohon ("Semua project" / nama). Catatan yang tidak cocok tetapi punya turunan
  yang cocok tetap tampil redup sebagai jalur. Filter tersimpan di URL (`?project=`) dan `localStorage`.
- `GET /notes` mendapat parameter `project_id`; beranda Catatan ikut menghormati filter.

## 3. Tambah-isi untuk Claude/API
- Kolom baru `notes.md_appendix text NOT NULL DEFAULT ''` (migrasi `00006`).
- `POST /notes/{id}/append` `{content_md, source}` → `Note`: menambahkan Markdown ke akhir **tanpa** membuang JSON
  BlockNote: server menambah ke `md_appendix` dan ke `content_md` (pembaca API langsung melihat isi lengkap),
  memperbarui `content_text`, `note_refs`, `version`.
- Web: saat membuka catatan dengan `md_appendix` tidak kosong, Markdown itu diubah ke blok, ditambahkan di akhir
  dokumen, lalu disimpan dengan PATCH berisi `content` + flag `merge_appendix: true` yang mengosongkan appendix
  (hanya bila `version` cocok). Blok yang baru masuk disorot sebentar (latar `accent2/10` memudar 1,5 s) dengan
  label kecil "ditambahkan oleh Claude" bila `source` = claude.
- **Invarian appendix** (wajib, diberi tes): selama `md_appendix` tidak kosong, `content_md` dan `content_text`
  yang disimpan server **selalu** = isi dari klien + `md_appendix`. Jadi PATCH ber-`content` **tanpa**
  `merge_appendix` (termasuk "Timpa dengan versiku" pada banner konflik) tidak menghapus tambahan Claude: server
  menyambung ulang `md_appendix` ke `content_md`/`content_text`, appendix tetap tersimpan, dan web akan
  menggabungkannya lagi saat catatan dibuka/dimuat ulang. Hanya PATCH dengan `merge_appendix: true` (dan `version`
  cocok) yang mengosongkan appendix, karena saat itu isinya sudah ada di `content` klien.
- Setelah "Muat versi terbaru" pada konflik akibat append, web langsung menjalankan alur gabung appendix di atas.
- Skill `tracker-aktivitas`: perbarui bagian Catatan — utamakan `append` untuk menambah (notulen, ringkasan,
  daftar tindakan), pakai format mention `catatanku://…` untuk menyebut PR/project/orang (ambil id dari `/meta`,
  `/pull-requests`, dll.), dan contoh "buat notulen meeting X di bawah catatan Y".

## Di luar cakupan
Upload, template, riwayat versi.

## Kriteria selesai
- Kriteria umum roadmap; tes Go untuk append (urutan, refs, `content_text`, versi, konflik `merge_appendix`,
  invarian appendix saat PATCH tanpa `merge_appendix`) dan untuk `isInternalLink` versi Go.
- Klik tautan "Catatan: …" di daftar kegiatan membuka catatan di tab yang sama; laporan Markdown menampilkan URL
  absolut.
- Skenario manual `[UJI]`: ubah 2 checklist jadi todo → muncul di halaman Todo & dashboard; selesaikan satu dari
  halaman Todo → kembali ke catatan, centang ikut; buka lagi dari catatan → todo terbuka lagi; set project &
  filter pohon; `curl` append dua kali saat catatan tertutup lalu buka → isi tergabung, format lama utuh, sorotan
  muncul; append saat catatan sedang terbuka → banner konflik dari 1B/1C bekerja tanpa kehilangan isi, dan pilih
  "Timpa dengan versiku" → `GET /notes/{id}` lewat curl tetap memuat teks tambahan Claude di `content_md`.
- Laporan `docs/catatan/laporan/2b.md`. Commit di `catatan-2b`. Jangan merge, push, atau `make install`.
