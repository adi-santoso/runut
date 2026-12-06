# Prompt tahap 3B — Template, favorit, terakhir dibuka

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md`, semua
laporan di `docs/catatan/laporan/`, kode Catatan (pohon, beranda, header, editor), `internal/sprint`.

Mulai dengan: `git switch main && git switch -c catatan-3b`

## Tujuan
Membuat catatan rutin jadi cepat (template) dan catatan penting mudah dijangkau (favorit, terakhir dibuka).

## Template
- Migrasi `00008`: kolom `notes.is_template boolean NOT NULL DEFAULT false`, `notes.pinned_at`, `notes.pinned_position`,
  `notes.opened_at` (lihat bagian di bawah). Template adalah catatan biasa yang
  tidak tampil di pohon utama, pencarian global, maupun beranda; ada bagian **Template** terpisah (di bawah pohon,
  bisa dilipat) untuk mengelolanya.
- Migrasi mengisi 5 template awal (pengecualian aturan "data hanya lewat API": ini data bawaan aplikasi, sama
  seperti kategori bawaan; jangan mengubah catatan milik user) (Markdown, boleh berisi checklist & heading):
  1. **Notulen meeting** — Peserta, Agenda, Catatan, Keputusan, Tindak lanjut (checklist).
  2. **1:1** — Kabar, Progres, Hambatan, Umpan balik, Rencana berikutnya.
  3. **Desain teknis / RFC** — Latar belakang, Tujuan & non-tujuan, Opsi, Usulan, Risiko, Rencana rilis.
  4. **Analisa insiden** — Ringkasan, Dampak, Kronologi, Akar masalah, Perbaikan, Pencegahan.
  5. **Catatan harian** — Fokus hari ini, Catatan, Besok.
- Template bawaan ditandai kolom `notes.builtin_key text NULL UNIQUE` (mis. `notulen`, `satu-satu`, `rfc`,
  `insiden`, `harian`); template buatan user (dari "Jadikan template") memakai `builtin_key` NULL.
  `-- +goose Down`: hapus **hanya** baris dengan `builtin_key IS NOT NULL`, lalu drop kolom-kolom baru. Template
  buatan user tetap ada sebagai catatan biasa (karena `is_template` ikut di-drop) — tulis konsekuensi ini sebagai
  komentar di migrasi dan di laporan. Seed memakai `ON CONFLICT (builtin_key) DO NOTHING`.
- Variabel di judul & isi: `{{tanggal}}` (mis. "Senin, 1 Desember 2026"), `{{tanggal_pendek}}` (1 Des 2026),
  `{{sprint}}` ("Sprint 13"), `{{judul_induk}}`. Diganti **di server** saat `POST /notes {template_id, parent_id}`
  (pada `content_md` dan pada teks di dalam `content` JSON). Fungsi penggantian diberi tes.
- UI: tombol Catatan baru menjadi tombol terpisah dengan panah → galeri template dalam `Dialog` (kartu dengan
  pratinjau isi, pencarian, navigasi keyboard). Halaman baru yang masih kosong menampilkan saran template di bawah
  judul (seperti Notion), hilang dengan fade begitu mulai mengetik. Menu ⋯ halaman: "Jadikan template".
- Skill Claude: contoh membuat catatan dari template ("buat notulen meeting weekly Wawawa").

## Favorit
- `notes.pinned_at timestamptz NULL`. Bintang di header halaman & di menu ⋯ pohon (`PATCH {pinned: true|false}`).
- Bagian **Favorit** di atas pohon (urutan bisa diatur dengan drag; simpan urutan, mis. `pinned_position`),
  animasi bintang saat diaktifkan (scale pop singkat), item masuk/keluar bagian Favorit dengan transisi tinggi.

## Terakhir dibuka
- `notes.opened_at timestamptz NULL`, diperbarui lewat `POST /notes/{id}/opened` (debounce di klien; **tidak**
  menaikkan `version` atau `updated_at`).
- Beranda Catatan: baris "Terakhir dibuka" (kartu horizontal yang bisa digeser) di atas "Baru diubah".
- Palet ⌘/ dengan kata kunci kosong: 5 catatan terakhir dibuka.

## Di luar cakupan
Riwayat versi, berbagi, template untuk jenis data lain.

## Kriteria selesai
- Kriteria umum roadmap; tes Go untuk variabel template & pemfilteran `is_template`.
- Skenario manual `[UJI]`: buat catatan dari tiap template (variabel terganti), jadikan catatan sebagai template,
  sunting template lalu pakai lagi; pin 3 catatan, urutkan, lepas; beranda & palet menampilkan terakhir dibuka.
- Laporan `docs/catatan/laporan/3b.md` + screenshot galeri template & bagian favorit. Commit di `catatan-3b`.
  Jangan merge, push, atau `make install`.
