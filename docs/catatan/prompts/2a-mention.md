# Prompt tahap 2A — Mention & tautan antarhalaman

Kamu bekerja di repo **catatanku**. Baca dulu: `AGENTS.md`, `docs/konteks-ai.md`, `docs/catatan/roadmap.md`, semua
laporan di `docs/catatan/laporan/`, kode editor Catatan (tahap 1C), `web/src/components/PrDetail.tsx`,
`ActivityForm.tsx`, `DecisionForm.tsx`, `capture.tsx`, `badges.tsx`, dan query `Search` di
`internal/store/queries/views.sql`.

Mulai dengan: `git switch main && git switch -c catatan-2a`

## Tujuan
Catatan terhubung ke data kerja: ketik **@** untuk menyebut project, orang, PR, kegiatan/todo, keputusan, atau
catatan lain; ketik **[[** untuk menautkan halaman. Sebutan tampil sebagai chip hidup, dan dari sisi data terkait
terlihat "Catatan terkait".

## Format penyimpanan
- Di Markdown, mention ditulis sebagai tautan: `[@Label](catatanku://<kind>/<id>)`, `kind` ∈
  `project, person, pull_request, activity, decision, note`. Ini juga format yang dipakai Claude lewat API.
- Di BlockNote: inline content kustom `mention` dengan props `{kind, id, label}`; ekspor Markdown menghasilkan format
  di atas; saat mengimpor Markdown (catatan dari API), tautan `catatanku://` diubah kembali menjadi mention.

## Backend
- Migrasi `00005_note_refs.sql`: tabel `note_refs (note_id → notes ON DELETE CASCADE, kind, ref_id,
  PRIMARY KEY (note_id, kind, ref_id))` + indeks `(kind, ref_id)`. Enum/constraint untuk `kind`.
- Setiap kali isi catatan disimpan (POST/PATCH), server mengurai `content_md` untuk tautan `catatanku://kind/id`
  dan mengganti baris `note_refs` catatan itu (fungsi di `internal/notes` + tes). Isi migrasi juga mengisi ulang
  refs dari catatan yang sudah ada (boleh lewat kode saat startup sekali, atau SQL regex — pilih dan jelaskan).
- `GET /notes/mention-suggestions?q=&limit=` → daftar `{kind, id, label, sublabel, icon?}` lintas jenis, maks 5 per
  jenis, diurutkan relevansi; `q` kosong → saran terkini (PR minggu ini, project aktif, kegiatan terbuka, catatan
  terakhir diubah). Tabel `projects` **tidak punya kolom alias**: project dicocokkan dengan `name` dan pola repo di
  `project_repos.pattern` (mis. `q=bridge` cocok dengan project yang punya pola `owner/bridge*`); orang dicocokkan
  dengan `people.name` dan `people.github_login`. Jangan menambah kolom alias di tahap ini.
- `GET /notes/backlinks?kind=&id=` → `NoteSummary[]` catatan (aktif) yang menyebut entitas itu.
- `Note` mendapat `backlinks: NoteSummary[]` (catatan lain yang menautkan catatan ini).

## Frontend
- **Menu saran**: `@` membuka menu kustom (gaya sama dengan slash menu dari 1C) dengan grup per jenis, ikon, sublabel
  (mis. `bridge#214 · approved`, `Todo · berjalan 3 hari`, `Project`), navigasi keyboard, debounce 120 ms, keadaan
  memuat tanpa kedip. `[[` membuka saran khusus catatan + baris "Buat halaman “<q>” di dalam catatan ini".
- **Chip** (inline, tidak memecah baris secara jelek): ikon per jenis + label; warna latar halus per jenis memakai
  token (`accent`, `accent2`, `warn`, `ok`). Chip PR menampilkan badge hasil review; chip kegiatan menampilkan
  status; chip catatan memakai ikon & judul **terkini** dari cache pohon.
- **Kartu pratinjau** saat hover 350 ms (popover `card`, fade + naik 4px): detail singkat per jenis (PR: repo, author,
  hasil, +/−; kegiatan: tanggal/rentang, status, project; keputusan: ringkasan; catatan: snippet). Data diambil
  *lazy* dan di-cache.
- **Klik chip**: PR → `openPr`, kegiatan → `openActivity({editing})`, keputusan → `openDecision`, catatan → navigasi,
  project → `/timeline?project=<id>`, orang → `/timeline?person=<id>`.
- **Catatan terkait**: bagian kecil di `PrDetail`, `ActivityForm` (mode ubah), `DecisionForm` (mode ubah) berisi
  daftar catatan dari `/notes/backlinks` (ikon + judul; klik menutup dialog lalu membuka catatan). Disembunyikan bila
  kosong; muncul dengan `animate-enter`.
- **Disebut di**: di bawah editor halaman catatan, daftar catatan yang menautkan halaman ini (dari `backlinks`).
- Entitas yang sudah dihapus/tidak ditemukan: chip abu-abu dengan label terakhir dan tooltip "tidak ditemukan".

## Di luar cakupan
Checklist → todo, properti project, endpoint tambah-isi, upload.

## Kriteria selesai
- Kriteria umum roadmap; tes Go untuk pengurai refs (termasuk tautan ganda, id tidak valid, kind tidak dikenal).
- Skenario manual `[UJI]`: sebut satu dari tiap jenis, refresh → chip utuh; buat catatan lewat API dengan Markdown
  berisi `catatanku://pull_request/<id>` → tampil sebagai chip; buka PR itu → "Catatan terkait" menampilkannya;
  `[[` membuat subhalaman baru; ganti judul catatan yang disebut → chip ikut berubah.
- Laporan `docs/catatan/laporan/2a.md` + screenshot menu saran, chip, kartu pratinjau (terang & gelap).
  Commit di `catatan-2a`. Jangan merge, push, atau `make install`.
