# catatanku

Log kerja tech lead: review PR, keputusan teknis, analisa, meeting, insiden — lokal di `http://localhost:7777`.
Dokumen: [fitur](docs/fitur.md) · [rancangan teknis](docs/rancangan-teknis.md) · API: `http://localhost:7777/api/docs`.

## Menjalankan

Prasyarat: Go 1.27, Node 24, PostgreSQL 18 (Homebrew, jalan sebagai service), `sqlc` (brew).

```bash
make install        # build web + binary, pasang layanan launchd (jalan otomatis saat login)
bin/catatanku status
```

| Perintah | Fungsi |
|---|---|
| `make dev` | API di :7778 + Vite di :5173 (hot reload), tidak mengganggu layanan di :7777 |
| `make gen` | regenerasi kode dari `api/openapi.yaml` dan query SQL |
| `make test` | test Go (butuh database `catatanku_test`) |
| `bin/catatanku backup` | backup manual (`backup/`, otomatis harian 03:00, simpan 30 hari) |
| `bin/catatanku import-xlsx <file> --dry-run` | impor tracker Excel lama |
| `bin/catatanku uninstall` | lepas layanan launchd (data tidak disentuh) |

Log layanan: `~/Library/Logs/catatanku.log`.

## Aturan

- Semua penulisan data lewat API `/api/v1` (kontrak: `api/openapi.yaml`). Jangan menulis langsung ke database.
- Kode `*.gen.go` dan `web/src/api/schema.gen.ts` dihasilkan `make gen`, jangan diedit manual.
