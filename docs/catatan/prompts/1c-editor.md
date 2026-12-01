# Prompt tahap 1C — Editor blok (BlockNote)

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md` (§5–6), `docs/catatan/roadmap.md`
(§Model data — aturan isi & versi), laporan `docs/catatan/laporan/1a.md` dan `1b.md`, lalu kode halaman Catatan dari
tahap 1B (pengendali simpan, hook catatan, header halaman), `web/src/index.css`, `web/src/components/capture.tsx`.

Mulai dengan: `git switch main && git switch -c catatan-1c`

## Tujuan
Mengganti tampilan `content_md` read-only dengan **editor blok BlockNote** yang menyatu dengan desain aplikasi dan
terasa semulus Notion: mengetik tanpa jeda, autosave tak terasa, menu-menu yang rapi dan beranimasi halus.

## Dependensi
- `@blocknote/core`, `@blocknote/react`, `@blocknote/mantine` — versi stabil terbaru yang mendukung React 19.
  Cek peer dependency Mantine terhadap proyek; CSS BlockNote/Mantine hanya diimpor di chunk *lazy* Catatan.
- Opsional: `@blocknote/code-block` untuk highlight kode — hanya bila chunk tambahannya wajar (laporkan ukuran gzip);
  muat *lazy*.

## Editor
- Komponen `NoteEditor` dengan `useCreateBlockNote`; dibuat ulang per id catatan. Isi awal: `content` JSON; bila
  `content` NULL → `tryParseMarkdownToBlocks(content_md)`. Hormati juga catatan kosong (satu paragraf kosong).
- **Bahasa Indonesia**: buat kamus `id` (salin struktur kamus `en` BlockNote) — slash menu (judul, subjudul, alias
  pencarian dalam bahasa Indonesia & Inggris), placeholder ("Ketik '/' untuk perintah", "Judul", "Daftar", …),
  toolbar, tooltip.
- Slash menu: heading 1–3, paragraf, daftar berpoin/bernomor, **checklist**, **toggle** (bila tersedia di versi
  yang dipakai), kutipan, kode, tabel, pemisah, gambar dari URL saja (upload baru di tahap 3A — sembunyikan item
  video/audio/file/upload).
- Perilaku keyboard: Enter di judul → fokus ke awal editor; ↓ di akhir judul → editor; Backspace di awal blok pertama
  yang kosong → kembali ke judul. Pintasan Markdown bawaan (`#`, `-`, `[]`, `>`, ``` ``` ```) harus jalan.
- **Konflik pintasan**: di dalam editor, ⌘K adalah "sisipkan tautan" (bawaan BlockNote) — handler global ⌘K di
  `capture.tsx` harus mengabaikan event yang berasal dari dalam editor. ⌘/ tetap membuka pencarian global.

## Tampilan (bagian terpenting tahap ini)
- Petakan variabel tema BlockNote (`--bn-colors-*`, font, radius) ke token aplikasi lewat CSS (mis. di
  `catatan.css` dengan selector pembungkus), **bukan** dengan memasang ulang editor saat tema berganti — perpindahan
  tema (termasuk animasi lingkaran View Transition) harus mulus. Tema `system` mengikuti `prefers-color-scheme`.
- Tipografi: Geist, 16px, line-height 1.7; H1 30px / H2 24px / H3 20px semibold dengan jarak atas lebih lega; kode
  inline `bg-sunken` radius 4px; blok kode `bg-sunken` radius 10px font mono 14px; kutipan garis kiri `accent2`;
  checklist yang dicentang memudar + coret halus (transisi). Lebar isi sejajar dengan judul (kolom ±720px).
- Menu & popover (slash, toolbar format, tautan, side menu `⋮⋮`/`+`, menu warna): gaya `card` aplikasi (border
  `line`, radius 12px, bayangan, blur di tema gelap), item hover `bg-sunken`, item terpilih `bg-accent/10`, muncul
  dengan fade + scale .98 (`--dur-fast`, `--ease`). Hilangkan sisa gaya Mantine yang tidak serasi (font, warna biru
  bawaan, bayangan tebal).
- Seleksi teks memakai warna `accent` transparan; kursor tidak berkedip berlebihan; placeholder `text-faint`.
- Drag blok: handle muncul halus saat hover, indikator jatuh berwarna `accent`.

## Autosave & konflik
- Sambungkan ke pengendali simpan dari 1B: `onChange` → debounce 600 ms → PATCH `{version, content,
  content_md: blocksToMarkdownLossy, content_text}` (judul ikut bila berubah). Satu permintaan berjalan; perubahan
  selama permintaan berjalan dikirim sesudahnya dengan `version` baru.
- **Jangan pernah** menyuntikkan respons server kembali ke editor (kursor/seleksi tidak boleh meloncat); ambil
  `version` saja dan perbarui cache pohon (judul, snippet) dengan `setQueryData`.
- Flush saat pindah halaman, `visibilitychange` ke hidden, dan `pagehide` (keepalive).
- 409: banner dari 1B. "Muat versi terbaru" mengganti isi editor dengan versi server (`replaceBlocks`) disertai
  fade; "Timpa dengan versiku" mengirim ulang isi lokal memakai `version` terbaru.
- Error jaringan: isi tetap di editor, status "Gagal menyimpan · Coba lagi", coba ulang otomatis dengan backoff.

## Performa
- Tidak ada re-render React per ketukan di luar editor (jangan simpan seluruh dokumen di state React; pakai ref).
- Uji catatan besar: buat lewat API (`content_md` ±1.500 baris campuran heading/daftar/kode/tabel). Mengetik harus
  tetap mulus (laporkan pengamatan; profil singkat di Chrome Performance bila bisa).
- Skeleton saat memuat chunk editor dan data, ukurannya sama dengan tampilan akhir.

## Di luar cakupan
Mention, upload, template, riwayat versi, pencarian ⌘/ untuk catatan.

## Kriteria selesai
- Kriteria umum roadmap terpenuhi; chunk editor hanya dimuat di rute Catatan (sebutkan ukuran chunk di laporan).
- Skenario manual `[UJI]`: tulis catatan berisi semua jenis blok, refresh → identik; ganti tema saat editor terbuka;
  buka catatan yang dibuat lewat API dengan Markdown saja → tampil sebagai blok, edit → `content` terisi; simulasikan
  konflik (PATCH lewat `curl` saat halaman terbuka) → banner muncul dan kedua pilihan bekerja; matikan server sesaat
  → status gagal lalu pulih sendiri.
- Laporan `docs/catatan/laporan/1c.md` + screenshot terang/gelap (slash menu, toolbar, catatan panjang).
  Commit di `catatan-1c`. Jangan merge, push, atau `make install`.
