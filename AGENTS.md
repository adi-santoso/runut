# catatanku — log kerja tech lead

Folder ini berisi aplikasi **catatanku** (Go + React + PostgreSQL) yang berjalan lokal di `http://localhost:7777`.

**Mencatat / membaca catatan kerja**: selalu lewat API (`http://localhost:7777/api/v1`, spesifikasi di
`/api/openapi.json`). Ikuti `.claude/skills/tracker-aktivitas/SKILL.md`. Jangan menulis langsung ke database,
dan jangan mengubah Excel lama di `arsip/` (arsip, sudah tidak dipakai).

Kegiatan yang diminta dicatat user dianggap **sudah selesai** (status `done`); pakai `todo` hanya bila user
bilang belum dikerjakan. Isi `"source": "claude"` (atau nama AI-mu) pada setiap tulisan.

**Mengubah kode aplikasi**: baca dulu `docs/konteks-ai.md` (aturan, struktur, konvensi, standar tampilan & motion),
lalu `README.md` dan `docs/rancangan-teknis.md`. Fitur Catatan dikerjakan bertahap: `docs/catatan/roadmap.md`.
Kode turunan dibuat dengan `make gen` (sqlc, oapi-codegen, openapi-typescript) — jangan edit file `*.gen.go` /
`schema.gen.ts` manual. Layanan dipasang ulang dengan `make install` setelah perubahan direview & digabung ke `main`
(AI yang didelegasikan tidak menjalankannya — lihat `docs/konteks-ai.md` §2).
