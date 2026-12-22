# Runut — Daftar Fitur (v0.2, sudah dikonfirmasi)

Aplikasi web lokal untuk mencatat seluruh pekerjaan tech lead (review PR, keputusan teknis, analisa, meeting, insiden), supaya pertanyaan *"ngapain aja di waktu X?"* bisa dijawab dengan data, dan laporan sprint/bulanan bisa dibuat dalam sekali klik.

**Stack:** Go (backend + API) · React + Vite + Tailwind + Radix/shadcn + TanStack Query + Recharts (frontend) · PostgreSQL 18 lokal (Homebrew) · satu binary.
**Tema:** Luminous (terang) & Aurora (gelap).
Status tiap fitur: ✅ disetujui · ⏳ nanti (bukan versi pertama). Semua fitur ✅ masuk versi pertama.

---

## A. Fondasi

### A1. Aplikasi lokal satu binary ✅
- Backend Go dan hasil build React digabung jadi **satu file binary** (`runut`).
- Berjalan otomatis di latar belakang saat login macOS (launchd), di `http://localhost:7777`.
- Hanya bisa diakses dari laptop sendiri (`127.0.0.1`), tanpa login.
- Perintah bantu: `runut status | backup | open`.

### A2. Database & backup ✅
- Data di **PostgreSQL 18 lokal** yang sudah terpasang (Homebrew, jalan otomatis), database `catatanku`.
- Migrasi skema berversi (dijalankan otomatis saat aplikasi start).
- **Backup otomatis harian** dengan `pg_dump` ke `~/Konnco/catatanku/backup/` (jam 03:00 atau saat aplikasi pertama jalan hari itu), disimpan 30 hari.
- Backup tambahan otomatis sebelum impor data / migrasi skema.
- Ekspor & impor seluruh data ke JSON (untuk pindah laptop / jaga-jaga).
- Penghapusan data = **soft delete** (masuk "Sampah", bisa dipulihkan 30 hari) — belajar dari kejadian file Excel terhapus.

### A3. Tema ✅
- Luminous (terang) dan Aurora (gelap), **otomatis mengikuti pengaturan macOS**, plus tombol ganti manual.

### A4. Pengingat sore ✅
- Notifikasi macOS di jam yang bisa diatur (default 16:30, hari kerja) bila hari itu belum ada catatan non-PR.
- Klik notifikasi → membuka catat cepat.

---

## B. Pencatatan

### B1. Kegiatan ✅
Setiap kegiatan merekam satu aktivitas kerja di luar review PR.
- Field: tanggal, **jam mulai–selesai (opsional; durasi dihitung otomatis)** atau durasi saja, project, kategori, judul, orang yang terlibat (opsional), status, keterangan (Markdown), link (bisa lebih dari satu), tag (opsional).
- **Status default `Done`** — yang dicatat dianggap sudah dikerjakan.
- Bisa diedit, dihapus (soft delete), diduplikasi (untuk kegiatan rutin seperti meeting mingguan).

### B2. Catat cepat & command palette (⌘K) ✅
- Satu kolom ketik di dashboard + shortcut **⌘K** dari halaman mana pun.
- Pengenalan sederhana dari teks (bukan AI):
  - `45m` / `1j` / `1.5h` → durasi
  - `#wawawa` → project
  - `@meeting` / `@keputusan` → kategori
  - `kemarin` / `jumat` / `12/11` → tanggal (default hari ini)
  - `09:00-10:30` → jam mulai–selesai
- Contoh: `Diskusi arsitektur refund QRIS #wawawa @keputusan 45m` → langsung tersimpan.
- Preview hasil pengenalan ditampilkan sebelum Enter.

### B3. Todo ✅
- Kegiatan dengan status `Todo` / `In Progress` / `Blocked`, plus prioritas & deadline.
- Halaman Todo: daftar terbuka, urut deadline, tandai selesai sekali klik (tanggal selesai tercatat).
- Panel "Perlu tindak lanjut" di dashboard: todo lewat deadline + PR yang masih Request Changes.

### B4. Keputusan teknis ✅
Catatan khusus ala ADR ringan, supaya bisa menjawab *"kenapa dulu diputuskan begitu?"*.
- Field: judul, tanggal, project, **konteks/masalah**, **opsi yang dipertimbangkan**, **keputusan**, **alasan**, **dampak/konsekuensi**, status (`Diusulkan` / `Diterima` / `Diganti`), pihak yang terlibat, link (PR, dokumen, kegiatan terkait).
- Bisa ditandai "diganti oleh" keputusan lain (riwayat keputusan).
- Pihak yang terlibat dipilih dari data orang (G3).
- Halaman Keputusan Teknis: daftar + pencarian + filter project.

---

## C. Review PR

### C1. Sinkronisasi GitHub ✅
- Memakai `gh` yang sudah login (akun `adisantoso-konnco`); tidak perlu token terpisah.
- Tombol **Sync PR** + **otomatis tiap 2 jam di jam kerja**.
- Aturan (sama dengan sekarang):
  - Tanggal = review pertama kamu (WIB).
  - Hasil = keputusan terakhir (Approved / Request Changes / Commented).
  - Ronde review = jumlah Request Changes + 1 bila Approved.
  - Jumlah komentar inline kamu.
- Data tiap PR dari GitHub: **jumlah file berubah, jumlah commit, baris ditambah/dihapus, link PR, dan daftar commit beserta link masing-masing**, plus status PR (open/merged/closed) dan branch tujuan.
- PR yang sudah ada diperbarui bila hasilnya berubah; riwayat setiap review (waktu + status) disimpan, bukan hanya hasil akhir.
- Pemetaan repo → project bisa diatur (mis. `wawawa-payment-bridge*` → Wawawa).

### C2. Halaman Review PR ✅
- Tabel PR: tanggal, project, judul, author, hasil, ronde, komentar, **file berubah, commit, +/− baris**, link GitHub.
- Filter periode / project / hasil / author; pencarian judul.
- Detail PR: timeline review kamu (Request Changes → Approved), **daftar commit (pesan + link ke commit)**, catatan pribadi, durasi review (opsional, diisi manual).

---

## D. Sprint & periode

### D1. Sprint ✅
- Sprint 2 mingguan, **nomor + nama bisa diedit**.
- **Tanggal mulai dan selesai bisa diedit** untuk kejadian khusus (libur, sprint dipercepat/diperpanjang); sprint sesudahnya ikut bergeser otomatis (bisa dimatikan).
- Sprint 14 = Sen 16 Nov – Jum 27 Nov 2026; sprint sebelumnya dihitung mundur (sprint 11 mulai 5 Okt).
- Sprint berikutnya dibuat otomatis saat sprint berjalan berakhir.
- Catatan/goal sprint (opsional).

### D2. Filter periode ✅
- Mode **Sprint / Bulan / Kustom** + navigasi ‹ › di semua halaman.
- Filter project (satu atau beberapa).

---

## E. Tampilan

Di desktop, tombol di bagian atas sidebar utama menciutkan menu menjadi deretan ikon atau membuka kembali labelnya. Browser mengingat pilihan ini. Di Catatan, editor ikut melebar dan panel pohon halaman bisa diatur terpisah.

### E1. Dashboard ✅
Sesuai mockup `mockup/dashboard-mockup.html`:
- Ringkasan naratif periode (Pribadi / Manajemen, tombol Salin).
- KPI: PR direview (+ perbandingan periode sebelumnya), langsung approve 🔒, perlu revisi, keputusan teknis, kegiatan lain.
- Grafik aktivitas per hari (PR vs kegiatan lain) — klik batang → timeline hari itu.
- PR per project, kategori kegiatan.
- Timeline singkat, keputusan teknis terbaru, perlu tindak lanjut.

### E2. Timeline harian ✅
- Halaman utama untuk menjawab *"tanggal X ngapain"*: per hari, gabungan kegiatan + review PR (dikelompokkan per project, bisa dibuka) + keputusan teknis.
- Lompat ke tanggal tertentu (kalender).

### E3. Pencarian global ✅
- Lewat ⌘K: cari kegiatan, PR, keputusan teknis berdasarkan kata kunci; hasil langsung bisa dibuka.

---

## F. Laporan

### F1. Laporan sprint & bulanan ✅
- Dua versi:
  - **Pribadi**: lengkap — semua angka termasuk rasio langsung approve, daftar PR, semua kegiatan per hari.
  - **Manajemen**: ringkas & naratif — jumlah PR & project, highlight keputusan teknis/analisa/insiden, tanpa persentase langsung approve.
- Ekspor:
  - **salin Markdown** dan unduh `.md`
  - **cetak/PDF** lewat tampilan cetak browser
  - **Excel (.xlsx)**: sheet ringkasan + daftar kegiatan + daftar PR
  - **HTML presentasi**: satu file `.html` berbentuk slide (template dasar bertema Luminous: judul sprint, angka utama, grafik, highlight keputusan/insiden, rincian per project), siap dibuka di browser untuk presentasi tanpa internet
- Ringkasan naratif dibuat dari template (bukan AI). Bila kurang pas, Claude bisa membuat versi lain dari data lewat API.

### F2. Arsip laporan ⏳
- Simpan laporan yang sudah dikirim (snapshot) supaya tidak berubah walau data diedit.

---

## G. Master data

### G1. Project ✅
- Tambah / ubah / arsipkan project, warna project, pemetaan repo GitHub.
- Project baru dari sync otomatis dibuat sendiri (tanpa batas 15 project seperti di Excel).

### G2. Kategori ✅
- Default: PR Review, **Keputusan Teknis**, **Analisa**, Coding, Meeting, 1:1/Mentoring, Planning, Incident/Bug, Arsitektur, Dokumentasi, Lainnya.
- Bisa ditambah, diubah nama, diberi warna/ikon, diarsipkan.

---

### G3. Orang ✅
- Daftar anggota tim: nama, username GitHub, peran, project yang dipegang, aktif/tidak.
- Author PR otomatis dikenali dari username GitHub saat sync (orang baru ditambahkan otomatis, tinggal dilengkapi namanya).
- Orang bisa ditautkan ke kegiatan dan keputusan teknis (peserta / pihak terlibat).
- Filter per orang di halaman PR, timeline, dan laporan (mis. "PR siapa yang paling sering perlu revisi" — hanya di laporan pribadi).

## H. API & integrasi

### H1. REST API ✅
- Semua tampilan web dan semua pencatatan (termasuk oleh Claude/AI lain) lewat API `/api/v1/...` — tidak ada yang menulis langsung ke database.
- Dokumentasi **OpenAPI** di `/api/docs`.
- Endpoint utama: kegiatan, keputusan, PR, sprint, project, kategori, ringkasan/statistik, laporan, sync, backup.

### H2. Skill Claude & AI lain ✅
- Skill `tracker-aktivitas` dan `AGENTS.md` diperbarui: mencatat & sync lewat API (`curl localhost:7777/api/v1/...`).
- Perintah seperti "catat X", "update PR hari ini", "buatkan laporan sprint 13" tetap jalan seperti sekarang.

### H3. Migrasi data Excel ✅
- Impor sekali dari `work_logs_adi.xlsx`: semua kegiatan + 135 PR + project/kategori.
- Data PR sekaligus dilengkapi ulang dari GitHub (riwayat review lengkap).
- File Excel disimpan sebagai arsip, tidak diupdate lagi.

---

## I. Ide untuk nanti ⏳
- Tarik meeting otomatis dari Google Calendar.
- Tautan ke task ClickUp.
- Statistik jangka panjang (tren per bulan/kuartal, project paling banyak menyita waktu).
- Ringkasan AI langsung dari aplikasi.

---

## J. Catatan

### J1. Halaman dan editor blok ✅

- Halaman bersarang dengan ikon emoji, breadcrumb, pengurutan lewat drag, dan panel pohon.
- Editor blok dengan simpan otomatis, resolusi konflik, dan konversi Markdown dari API.
- Halaman memakai lebar penuh secara bawaan. Matikan **… → Lebar penuh** untuk membaca dalam kolom yang lebih sempit. Pilihan tersimpan per halaman di browser.
- Pilih **Compact** atau **Fill space** di atas setiap tabel. Fill space mengisi lebar editor dan Compact mengembalikan ukuran kolom semula.
- Sorot teks di paragraf atau sel tabel, pilih **Teks salin**, lalu klik ikon salin di samping teks. Pilih format yang sama lagi untuk melepasnya. Isinya tetap berupa teks biasa di catatan, riwayat, dan ekspor.
- Buka dari pencarian global ⌘/, pulihkan lewat Sampah, salin tautan, dan ekspor Markdown.

### J2. Sebutan, todo, dan tambahan Markdown ✅

- Sebut project, orang, PR, kegiatan, keputusan, atau catatan dengan `@`. Gunakan `[[` untuk menautkan halaman.
- Ubah checklist menjadi todo dengan status tersinkron. Kaitkan catatan dengan project dan filter pohon.
- Tambahkan Markdown lewat API dengan mempertahankan blok editor yang sudah ada.

### J3. Lampiran, template, dan riwayat ✅

- Tempel gambar atau seret berkas. Beri sampul gradien atau gambar dan atur posisinya.
- Buat halaman dari template. Favorit bisa diurutkan dan halaman yang baru dibuka muncul di beranda dan palet.
- Tinjau dan bandingkan versi terdahulu. Pemulihan menyimpan keadaan sebelumnya untuk aksi Batalkan.
