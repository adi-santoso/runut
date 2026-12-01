# Prompt tahap 3C — Riwayat versi

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md`, semua
laporan di `docs/catatan/laporan/`, handler `internal/api/notes.go`, pembersih upload (3A), kode editor Catatan.

Mulai dengan: `git switch main && git switch -c catatan-3c`

## Tujuan
Tidak ada tulisan yang hilang: snapshot otomatis, pratinjau versi lama dengan perubahan yang disorot, dan pemulihan
satu klik.

## Backend
- Migrasi `00009_note_versions.sql`: `note_versions (id, note_id → notes ON DELETE CASCADE, version int, title, icon,
  cover jsonb, content jsonb, content_md, created_at, source entry_source, reason text)`; `reason` ∈
  `auto, sebelum_api, sebelum_pulih, sebelum_timpa`. Indeks `(note_id, created_at DESC)`.
- Kebijakan snapshot (di dalam transaksi simpan, menyimpan **keadaan sebelum** perubahan):
  - `auto`: bila snapshot terakhir catatan itu lebih tua dari 10 menit dan isi/judul berubah.
  - `sebelum_api`: selalu sebelum tulisan dengan `source` api/claude (PATCH isi, append, merge appendix).
  - `sebelum_timpa`: sebelum PATCH "Timpa dengan versiku" (klien mengirim flag `overwrite: true`).
  - `sebelum_pulih`: sebelum memulihkan versi.
- Retensi (scheduler harian): simpan semua versi 7 hari terakhir; lebih lama dari itu sisakan satu per hari;
  hapus yang lebih tua dari 180 hari, tetapi selalu sisakan 20 versi terbaru per catatan. Fungsi pemilih versi yang
  dihapus diberi tes.
- Endpoint: `GET /notes/{id}/versions` (tanpa isi: id, version, title, created_at, source, reason, ukuran kasar),
  `GET /notes/{id}/versions/{versionId}` (dengan isi), `POST /notes/{id}/versions/{versionId}/restore {version}` →
  `Note` (409 bila `version` catatan berubah).
- Pembersih upload (3A) ikut memeriksa rujukan di `note_versions`.

## Frontend
- Menu ⋯ halaman → **Riwayat versi** membuka panel samping kanan (meluncur masuk 220 ms, editor menyempit halus,
  Esc menutup).
- Daftar versi dikelompokkan per hari ("Hari ini", "Kemarin", tanggal), tiap item: jam, sumber ("kamu", "Claude",
  "API"), alasan dalam bahasa manusia ("sebelum ditambah Claude"), panjang perubahan kasar.
- Memilih versi menampilkan pratinjau read-only (BlockNote non-editable) dengan sakelar **"Sorot perubahan"**:
  diff baris `content_md` (implementasi LCS sederhana di TS) — baris tambah `ok/10`, hapus `bad/10` dicoret.
  Navigasi ↑/↓ antarversi, transisi silang antar pratinjau.
- **Pulihkan versi ini** → konfirmasi singkat → isi editor diganti dengan fade, versi lama sebelum pulih tetap
  tersimpan (`sebelum_pulih`), toast "Dipulihkan · Batalkan" (Batalkan = pulihkan snapshot `sebelum_pulih`).
- Banner konflik 409 (1B/1C) mendapat tautan "Lihat riwayat".

## Di luar cakupan
Diff tingkat kata/format, kolaborasi waktu nyata, versi untuk jenis data lain.

## Kriteria selesai
- Kriteria umum roadmap; tes Go untuk kebijakan snapshot & retensi.
- Skenario manual `[UJI]`: edit beberapa kali dalam >10 menit (atau mundurkan waktu di tes), `append` dari curl →
  ada snapshot `sebelum_api`; buka riwayat, sorot perubahan, pulihkan lalu Batalkan; konflik → "Timpa" membuat
  snapshot `sebelum_timpa`.
- Perbarui `docs/fitur.md` (Catatan tingkat 3 ✅) dan `docs/rancangan-teknis.md`.
- Laporan `docs/catatan/laporan/3c.md` + screenshot panel riwayat. Commit di `catatan-3c`. Jangan merge, push,
  atau `make install`.
