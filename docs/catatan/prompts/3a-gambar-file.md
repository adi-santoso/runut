# Prompt tahap 3A — Gambar, file, dan sampul halaman

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md`, semua
laporan di `docs/catatan/laporan/`, `internal/config/config.go`, `internal/backup/backup.go`,
`internal/scheduler/scheduler.go`, `internal/httpserver/router.go`, kode editor Catatan.

Mulai dengan: `git switch main && git switch -c catatan-3a`

## Tujuan
Menempel screenshot, menyeret gambar/file ke catatan, mengubah ukuran gambar, dan memberi sampul halaman — semuanya
disimpan lokal, ikut ter-backup, dan dibersihkan bila tidak dipakai.

## Backend
- Konfigurasi `CATATANKU_UPLOAD_DIR` (default `~/Konnco/catatanku/uploads`; tambahkan `/uploads/` ke `.gitignore`).
- Migrasi `00007_uploads.sql`: `uploads (id text PK = sha256 hex isi file, filename, mime, size_bytes, width NULL,
  height NULL, created_at)`. File disimpan di `<dir>/<2 huruf awal id>/<id>`; unggahan isi yang sama = baris yang sama.
- `POST /uploads` (multipart, field `file`, maks 25 MB) → `{id, url, filename, mime, size_bytes, width, height}`.
  Jenis yang diizinkan: png, jpeg, gif, webp, pdf, txt, md, csv, zip, docx, xlsx, pptx (deteksi dari isi, bukan hanya
  ekstensi). SVG **ditolak** (risiko skrip).
- `GET /uploads/{id}/{filename}`: `Content-Type` benar, `X-Content-Type-Options: nosniff`,
  `Cache-Control: public, max-age=31536000, immutable`, file non-gambar dengan `Content-Disposition: attachment`.
  URL ini yang ditulis di Markdown: `![alt](/api/v1/uploads/<id>/<nama>)`.
- Sampul: `notes.cover` (jsonb nullable: `{type: "gradient", value}` atau `{type: "upload", id, y}` dengan `y` =
  posisi vertikal 0–100) di `NotePatch`/`Note`.
- **Backup**: setelah backup database harian, salin file upload yang belum ada ke `<backup dir>/uploads/` (isi
  berdasar hash, jadi cukup salin yang baru). Jelaskan di laporan.
- **Bersih-bersih** (scheduler, harian): hapus upload yang lebih tua dari 24 jam dan tidak dirujuk oleh `content_md`,
  `md_appendix`, atau `cover` catatan mana pun (termasuk yang ada di sampah). Fungsi pencari rujukan diberi tes.

## Frontend
- BlockNote `uploadFile` → `POST /uploads`. Tempel (⌘V) screenshot, seret file dari Finder, dan slash menu
  Gambar/File (aktifkan lagi item yang disembunyikan di 1C; video/audio tetap disembunyikan).
- Selama upload: placeholder dengan progres (bila memungkinkan `XMLHttpRequest`/stream untuk persentase), gambar
  muncul dengan fade setelah termuat, tidak ada lompatan tinggi (pakai `width`/`height` dari respons untuk rasio).
- Gambar: handle ubah ukuran yang rapi, perataan, keterangan (caption), klik → tampilan besar (lightbox) dengan
  animasi zoom dari posisi gambar, Esc untuk tutup.
- File non-gambar: kartu file (ikon jenis, nama, ukuran, tombol unduh).
- **Sampul halaman**: tombol hantu "Tambah sampul" di header; pilihan gradien preset (dibuat dari token warna
  aplikasi, serasi terang & gelap) atau unggah gambar; mode "Atur posisi" (seret vertikal), "Ganti", "Hapus".
  Tinggi sampul ±200px, ikon halaman menumpang separuh di tepi bawahnya seperti Notion. Transisi halus saat
  ditambah/dihapus.
- Ukuran/jenis ditolak → pesan jelas di toast.

## Di luar cakupan
Template, riwayat versi, video/audio, penyuntingan gambar.

## Kriteria selesai
- Kriteria umum roadmap; tes Go untuk validasi jenis, dedupe hash, pencari rujukan & bersih-bersih.
- Skenario manual `[UJI]`: tempel screenshot, seret PDF, ubah ukuran gambar, refresh → utuh; unggah file yang sama
  dua kali → satu file di disk; sampul gradien & gambar + atur posisi; hapus gambar dari catatan lalu jalankan
  bersih-bersih (boleh lewat fungsi/tes dengan waktu dimundurkan) → file terhapus; backup menyalin upload.
- Laporan `docs/catatan/laporan/3a.md` + screenshot. Commit di `catatan-3a`. Jangan merge, push, atau `make install`.
