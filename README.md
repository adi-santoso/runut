# <img src="web/public/runut.png" alt="" width="40" align="center"> Runut

**Setiap kerja punya jejak.**

Runut adalah ruang kerja lokal untuk engineer dan tech lead. Hubungkan catatan dengan PR, todo, dan keputusan teknis, lalu susun laporan sprint dari aktivitas harian. Buka [Runut](http://localhost:7777) setelah instalasi.

Dokumen: [fitur](docs/fitur.md) · [rancangan teknis](docs/rancangan-teknis.md) · API: `http://localhost:7777/api/docs`.

## Menjalankan

Prasyarat: Go 1.27, Node 24, PostgreSQL 18 (Homebrew, jalan sebagai service), `sqlc` (brew).

Untuk instalasi pertama, buat database lokal dengan `createdb -h /tmp catatanku` dan pasang dependensi web dengan `npm ci --prefix web`.

```bash
make install        # build web + binary, pasang layanan launchd (jalan otomatis saat login)
bin/runut status
```

| Perintah | Fungsi |
|---|---|
| `make dev-db` | sekali: buat `catatanku_dev` (salinan data asli) + `catatanku_dev_test` untuk mode dev & tes |
| `make dev` | API di :7778 + Vite di :5173 (hot reload) memakai salinan `catatanku_dev`, scheduler mati — data asli & layanan :7777 tidak tersentuh |
| `make dev-setup NAMA=x API_PORT=… WEB_PORT=…` | siapkan worktree lain (DB, port, `npm ci`) supaya bisa `make dev` bersamaan |
| `make gen` | regenerasi kode dari `api/openapi.yaml` dan query SQL |
| `make test` | test Go terhadap `<DB dev>_test` |
| `bin/runut backup` | backup manual (`backup/`, otomatis harian 03:00, simpan 30 hari) |
| `bin/runut import-xlsx arsip/work_logs_adi.xlsx --dry-run --force` | cocokkan ulang dengan tracker Excel lama (arsip) |
| `bin/runut uninstall` | lepas layanan launchd (data tidak disentuh) |

Log layanan tersedia di `~/Library/Logs/runut.log`.

### Kompatibilitas instalasi lama

Runut memakai database `catatanku`, folder backup dan unggahan yang sama, serta layanan `com.catatanku`. Perintah `bin/catatanku` mengarah ke `bin/runut`. Draf dan preferensi browser lama tetap terbaca. Tautan baru memakai `runut://` dan tautan `catatanku://` tetap didukung.

## Fitur singkat

- Catat cepat ⌘K, cari ⌘/; dashboard dengan antrean PR (perlu kureview · ada update · menunggu author), timeline, review PR (sync GitHub tiap 2 jam), keputusan teknis, todo.
- **Catatan** dengan halaman bersarang, editor blok, simpan otomatis, mention, checklist terhubung ke todo, ekspor Markdown, lampiran, template, favorit, dan riwayat versi.
- **Laporan** sprint/bulan, versi pribadi & manajemen: Markdown, cetak/PDF, Excel, presentasi HTML satu file
  (`GET /api/v1/reports/{md|html|slides|xlsx}?period=sprint:13&audience=management`).
- **Pengingat sore** (default 16:30, hari kerja) bila hari itu belum ada catatan selain review PR. Notifikasi yang bisa
  diklik memakai `terminal-notifier` (izinkan di System Settings → Notifications); tanpa izin memakai notifikasi biasa.
- Excel lama ada di `arsip/` dan tidak dipakai lagi. Claude/AI lain mencatat lewat API (lihat `AGENTS.md`).

## Aturan

- Semua penulisan data lewat API `/api/v1` (kontrak: `api/openapi.yaml`). Jangan menulis langsung ke database.
- Kode `*.gen.go` dan `web/src/api/schema.gen.ts` dihasilkan `make gen`, jangan diedit manual.
