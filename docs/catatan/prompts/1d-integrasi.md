# Prompt tahap 1D — Integrasi & poles tingkat 1

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md`,
laporan `docs/catatan/laporan/1a.md`–`1c.md`, serta `web/src/components/SearchPanel.tsx`, `QuickCapture.tsx`,
`capture.tsx`, `web/src/pages/Trash.tsx`, `.claude/skills/tracker-aktivitas/SKILL.md`, `docs/fitur.md`, `README.md`.

Mulai dengan: `git switch main && git switch -c catatan-1d`

## Tujuan
Menyambungkan Catatan ke seluruh aplikasi dan menyelesaikan tingkat 1 dengan poles akhir.

## Yang dikerjakan
1. **Pencarian global (⌘/)**: hasil berjenis `note` tampil dengan ikon emoji catatan (atau ikon dokumen), judul,
   jalur leluhur; Enter membuka `/catatan/:id` dan menutup palet. Bila tidak ada hasil, tawarkan baris
   "Buat catatan “<kata kunci>”". Di mode cari dengan kata kunci kosong, tampilkan 5 catatan terakhir diubah.
2. **Halaman Sampah**: item catatan (ikon, judul, "+N subhalaman"), pulihkan & hapus permanen bekerja, daftar
   beranimasi saat item hilang (tinggi menyusut halus, bukan lompat).
3. **Menu ⋯ halaman** (di header): Salin tautan, Salin sebagai Markdown, Unduh `.md` (nama file dari judul),
   Pindahkan ke… (dialog pemilih induk dengan pencarian), Hapus. Umpan balik lewat toast ("Tersalin").
4. **Pintasan** (tampilkan di tooltip & di bagian bawah panel pohon dalam teks kecil): ⌘\\ panel pohon,
   ⌘⇧L salin tautan, Enter/↓ dari judul ke editor. Pastikan tidak bentrok dengan pintasan browser/BlockNote —
   perhatikan ⌘⇧L di Safari (tampilkan sidebar) dan ⌘⇧C di Chrome (inspect). Uji di Chrome & Safari; bila
   bentrok, pilih kombinasi lain dan catat alasannya di laporan.
5. **Skill Claude** `.claude/skills/tracker-aktivitas/SKILL.md`: bagian baru "Catatan" — kapan dipakai (user bilang
   "buat catatan …", "tulis di catatan X", "baca catatan X"; **bukan** "catat …" yang berarti kegiatan), resep
   `curl` untuk daftar, baca (`content_md`), buat (`content_md`), ubah (PATCH dengan `version`, tangani 409 dengan
   GET ulang). Tambah pemicu di `description` frontmatter. Peringatan: PATCH `content_md` mengganti seluruh isi
   (format kaya bisa hilang) — tahap 2B akan menambah endpoint tambah-isi.
6. **Dokumentasi**: `docs/fitur.md` bagian baru "J. Catatan" (status ✅ untuk tingkat 1), `README.md` fitur singkat,
   `docs/rancangan-teknis.md` bila ada yang berubah. Rapikan istilah di `docs/fitur.md` bagian B: kalimat
   "Satu catatan = satu kegiatan non-PR" diganti memakai kata **kegiatan**, dan field "catatan (markdown)" disebut
   **keterangan** — supaya "Catatan" hanya berarti fitur halaman (lihat glosarium `docs/konteks-ai.md` §1).
   Jangan mengganti label UI yang sudah ada tanpa menyebutnya di laporan.
7. **Audit kehalusan** seluruh fitur tingkat 1 memakai standar `docs/konteks-ai.md` §6 — perbaiki temuan
   (lompatan layout, fokus keyboard tak terlihat, transisi kasar, kontras tema gelap, teks terpotong, state kosong).
   Catat daftar temuan & perbaikannya di laporan.

## Di luar cakupan
Mention, todo dari checklist, upload, template, riwayat versi.

## Kriteria selesai
- Kriteria umum roadmap terpenuhi.
- Skenario manual `[UJI]`: cari isi catatan dari halaman mana pun lalu buka; buat catatan dari palet; hapus subpohon →
  Sampah → pulihkan → hapus permanen; unduh .md dan bandingkan isinya; ikuti resep skill dengan `curl` dari awal
  sampai akhir (termasuk kasus 409).
- Laporan `docs/catatan/laporan/1d.md`. Commit di `catatan-1d`. Jangan merge, push, atau `make install`.
