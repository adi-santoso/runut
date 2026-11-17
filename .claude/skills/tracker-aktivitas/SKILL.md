---
name: tracker-aktivitas
description: Mengedit/menambah catatan di Tracker Aktivitas Tech Lead (file xlsx di folder ini). Pakai saat user minta "catat", "tambah kegiatan/todo", "cek PR ku hari ini", atau "update catatan sampai hari ini".
---

# Tracker Aktivitas Tech Lead

File: satu-satunya `*.xlsx` di folder ini (saat ini `work_logs_adi.xlsx`). Bahasa UI: Indonesia.
**Jangan edit xlsx dengan cara manual/ditimpa ulang** (rumus, validasi, conditional formatting, dan 6 grafik bisa rusak/hilang). Selalu pakai script di bawah; script otomatis bikin backup di `.backup/` sebelum menyimpan.

## Cara pakai (dari folder ini)

```bash
python3 -m pip install openpyxl          # sekali saja
S=.claude/skills/tracker-aktivitas/scripts/tracker.py
python3 $S info                                    # cek tanggal terakhir di Log & Detail PR
python3 $S sync-prs --since 2026-11-06 --dry-run   # lihat dulu PR yang akan dicatat
python3 $S sync-prs --since 2026-11-13 --until 2026-11-13   # hanya satu hari (opsi --dry-run diletakkan sebelum nama perintah: `$S --dry-run sync-prs ...`)
python3 $S sync-prs --since 2026-11-06              # tarik review PR dari GitHub (butuh `gh` login) -> Detail PR + Log
python3 $S add-activity --date 2026-11-09 --project Wawawa --category Meeting --text "Diskusi prototype" [--minutes 60]
```

Alur "update sampai hari ini": `info` → ambil tanggal terakhir → `sync-prs --since <tanggal terakhir>` (aman dijalankan ulang, PR yang sudah ada hanya diperbarui hasilnya) → tambahkan kegiatan non-PR lewat `add-activity` jika user menyebutkannya.

## Aturan data

- Yang user suruh catat = **sudah selesai** → Status `Done`, tanpa Prioritas/Deadline. Status Todo/In Progress/Blocked hanya jika user bilang belum dikerjakan (kalau begitu isi `--status Todo --priority Tinggi --deadline YYYY-MM-DD`).
- Kategori: PR Review, Coding, Meeting, 1:1/Mentoring, Planning, Incident/Bug, Arsitektur, Dokumentasi, Lainnya. Project harus ada di sheet **Master** (kolom A, maks 19); project baru otomatis ditambah ke Master, tapi sheet ringkasan (Dashboard, Bulanan, Per Project, Ringkasan PR) hanya memuat 15 project pertama — beri tahu user.
- Review PR **tidak** ditulis manual di Log: satu baris Log per (tanggal, project) berkategori `PR Review`, kolom Kegiatan/Durasi/Link berupa rumus yang menghitung dari sheet **Detail PR**. `sync-prs` mengurus ini.
- Detail PR: satu baris per PR. Tanggal = review pertama (WIB, UTC+7). Hasil = keputusan terakhir bukan-Commented (Approved / Request Changes / Commented). Review ke- = jumlah Request Changes + 1 bila Approved, selain itu max(jumlah RC, 1). Komentar = jumlah komentar inline user.
- Baris Log & Detail PR harus terurut tanggal; script mengurutkan otomatis (yang sama tanggal tetap urutan input). Jangan sisipkan baris/kolom dan jangan menggeser data.

## Struktur sheet (untuk referensi)

Panduan, **Log** (A Tanggal, B Project, C Kategori, D Kegiatan, E Durasi menit, F Status, G Prioritas, H Deadline, I Link/Ref, J Catatan; K–O otomatis; terisi sampai baris 500), **Detail PR** (header baris 4, data mulai baris 5 sampai 504; A–J input, K–N otomatis), Ringkasan PR, Todo Aktif, Harian, Bulanan, Per Project, Dashboard, Master. Kolom "(auto)" berisi rumus — jangan ditimpa. Rumus hanya fungsi era Excel 2007 (SUMIFS, COUNTIFS, INDEX/MATCH, SUMPRODUCT, IFERROR, HYPERLINK); jangan pakai XLOOKUP/FILTER.

## Catatan

- Rumus tidak ikut dihitung saat disimpan oleh openpyxl; nilainya muncul setelah file dibuka di Excel. Setelah update, minta user membukanya dan cek error.
- Dashboard/Bulanan/Harian punya filter periode di sel atas (mis. Bulanan B4 = "2026-11"); ubah di Excel, bukan lewat script.
