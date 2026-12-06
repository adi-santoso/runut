# Prompt tahap 1B — Kerangka UI Catatan (menu, pohon halaman, header)

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md` (khususnya §5–6),
`docs/catatan/roadmap.md`, `docs/catatan/laporan/1a.md`, dan komponen contoh: `web/src/components/Layout.tsx`,
`ui.tsx`, `Segmented.tsx`, `Collapse.tsx`, `capture.tsx`, `web/src/api/hooks.ts`, `web/src/index.css`.

Mulai dengan: `git switch main && git switch -c catatan-1b`

## Tujuan
Kerangka halaman **Catatan** yang sudah terasa premium: menu, rute, pohon halaman dengan drag & drop, header halaman
(ikon emoji, judul, breadcrumb), beranda Catatan. Editor blok baru di tahap 1C. Di tahap ini isi halaman cukup
ditampilkan sebagai teks `content_md` (abu-abu, read-only) dengan keterangan kecil "Editor menyusul".

## Dependensi
- `@atlaskit/pragmatic-drag-and-drop` + `@atlaskit/pragmatic-drag-and-drop-hitbox` (instruksi pohon) + bila perlu
  `…-react-drop-indicator` atau garis indikator buatan sendiri.
- Pemilih emoji ringan: `frimousse` (atau setara; jelaskan bila lain). Cek kompatibilitas React 19.
- Semua kode Catatan dimuat *lazy* (`React.lazy` + `Suspense`) supaya halaman lain tidak ikut membesar.

## Rute & tata letak
- Menu sidebar **Catatan** (ikon `NotebookPen`) setelah "Keputusan Teknis". Rute `/catatan` dan `/catatan/:id`.
- Area konten dibagi dua: **panel pohon** (lebar default 256px, bisa diubah dengan menyeret tepi 200–400px, tersimpan
  di `localStorage`; bisa disembunyikan dengan **⌘\\** dan tombol di panel, animasi lebar/opacity halus) dan **area
  halaman** (kolom isi maksimal ±720px di tengah, ruang napas lega seperti Notion).
- Di bawah breakpoint `lg` panel pohon menjadi laci (drawer) yang meluncur dari kiri dengan backdrop.
- Panel pohon tinggi penuh dengan scroll sendiri; area halaman scroll sendiri; header halaman (breadcrumb + status)
  menempel di atas saat di-scroll dengan latar blur.

## Data
- Hook baru di `web/src/api/hooks.ts` (atau `web/src/catatan/hooks.ts`): `useNoteTree()` → `['notes','tree']`,
  `useNote(id)` → `['notes', id]`, mutasi create/patch/move/delete/restore.
- **Jangan** memakai `useInvalidate()` untuk perubahan catatan; perbarui cache dengan `setQueryData` secara
  optimistis lalu sinkronkan dengan respons (rollback bila gagal).
- Satu **pengendali simpan** per halaman (dipakai juga oleh editor di 1C): menggabungkan perubahan judul/ikon (nanti
  isi) menjadi satu PATCH ber-`version`, debounce 500 ms, satu permintaan berjalan dalam satu waktu, flush saat pindah
  halaman / `pagehide` (`fetch` dengan `keepalive`). Status: "Menyimpan…" → "Tersimpan" (memudar setelah 1,5 s) →
  "Gagal menyimpan · Coba lagi". 409 → banner di atas halaman: "Catatan ini berubah di tempat lain" dengan tombol
  "Muat versi terbaru" dan "Timpa dengan versiku".

## Pohon halaman
- Elemen: chevron (berputar 90° saat terbuka), ikon emoji atau ikon dokumen default, judul (terpotong rapi; kosong →
  "Tanpa judul" abu-abu). Item aktif: `bg-accent/10 text-accent`. Indentasi 14px per level dengan garis panduan tipis.
- Saat hover: tombol **+** (halaman baru di dalamnya) dan **⋯** (menu: Ganti nama, Tambah halaman di dalam,
  Pindahkan ke akar, Hapus). Menu memakai gaya `card`, muncul dengan fade + scale .98 (`--dur-fast`), navigasi
  keyboard, tutup dengan Esc/klik luar.
- Buka/tutup memakai `Collapse` (animasi tinggi halus); status terbuka tersimpan di `localStorage`; leluhur halaman
  aktif otomatis terbuka.
- Ganti nama inline (klik ganda atau dari menu): Enter simpan, Esc batal; judul di header ikut berubah langsung.
- **Drag & drop**: urutkan dan pindah induk. Garis indikator sebelum/sesudah (dengan indentasi sesuai level tujuan),
  sorotan latar untuk "jadikan anak", item yang diseret tampil semi transparan, folder otomatis terbuka setelah hover
  500 ms, tidak bisa dijatuhkan ke turunannya sendiri. Pembaruan optimistis lalu `POST /notes/{id}/move`; respons
  pohon lengkap menggantikan cache. Item yang berpindah melakukan animasi FLIP singkat ke posisi baru.
- Aksesibilitas: `role="tree"`/`treeitem`, `aria-expanded`, `aria-level`, `aria-selected`; ↑/↓ pindah fokus,
  →/← buka/tutup, Enter membuka halaman.
- Atas panel: tombol **Catatan baru** (membuat catatan akar, langsung terbuka, fokus ke judul).

## Halaman catatan
- Breadcrumb leluhur (bisa diklik; jalur panjang diringkas dengan "…").
- Ikon: bila ada, emoji besar (±56px) — klik membuka pemilih emoji (popover `card`, pencarian, emoji terakhir
  dipakai); bila belum ada, tombol hantu "Tambah ikon" muncul saat kursor di area header. Ada "Hapus ikon".
- Judul: `textarea` yang tingginya mengikuti isi, 40px semibold, placeholder "Tanpa judul". Perubahan langsung
  terlihat di pohon (cache) dan disimpan lewat pengendali simpan.
- Pindah antarhalaman: konten halaman crossfade/naik halus (pakai `animate-enter` dengan `key` id), skeleton yang
  bentuknya sama dengan header + beberapa baris saat memuat. Tidak boleh ada lompatan tata letak.
- Hapus (menu ⋯ di pohon atau di header): dialog konfirmasi (`Dialog`) yang menyebut jumlah subhalaman; setelah itu
  pindah ke induk / beranda dan tampilkan **toast** "Dipindah ke sampah · Batalkan" selama 6 s (komponen toast kecil
  baru yang bisa dipakai ulang: muncul dari bawah, menumpuk rapi, hormati reduced motion).

## Beranda `/catatan`
- Judul "Catatan", tombol Catatan baru, dan grid kartu "Baru diubah" (12 terbaru): ikon, judul, `snippet` 2 baris,
  jalur leluhur kecil, "diubah 3 jam lalu" (`ago` di `lib.ts`). Kartu hover sedikit terangkat (shadow + translateY -1px).
- Keadaan kosong yang ramah dengan ilustrasi ikon & ajakan membuat catatan pertama.

## Di luar cakupan
Editor blok, pencarian ⌘/, halaman Sampah, ekspor, mention, upload.

## Kriteria selesai
- Kriteria umum roadmap (gen/tes/tsc/build, console bersih, tema terang/gelap/system, reduced motion, lebar 1280 &
  900px) terpenuhi. Halaman lain tidak membawa chunk Catatan (cek output `vite build`).
- Skenario manual di port web worktree dengan data `[UJI]`: buat 5 catatan, susun 3 level dengan drag, ganti nama inline, ubah
  ikon & judul, refresh → semua bertahan; hapus + Batalkan; tutup/buka panel dengan ⌘\\; mode laci di lebar sempit.
- Laporan `docs/catatan/laporan/1b.md` (sertakan 3–4 screenshot terang & gelap bila bisa, simpan di
  `docs/catatan/laporan/img/`). Commit di `catatan-1b`. Jangan merge, push, atau `make install`.
