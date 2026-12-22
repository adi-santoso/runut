# Lebar halaman, tabel, dan teks salin

## Ringkasan

- Halaman memakai lebar penuh secara bawaan. Setiap halaman bisa kembali ke kolom baca.
- Tiap tabel menyimpan pilihan Compact atau Fill space di dokumen.
- Format Teks salin menambahkan tombol salin pada teks pilihan di paragraf atau sel.

## Perubahan

- `NoteDetail.tsx`, `NoteMenu.tsx` dan `noteDetail.css` mengatur lebar, menyimpan preferensi per halaman di browser, dan menyesuaikan tinggi judul saat lebar berubah.
- `NoteMention.tsx` mendaftarkan properti tabel dan gaya teks pada skema editor yang juga dipakai untuk riwayat.
- `noteTable.ts` memakai tampilan tabel bawaan BlockNote agar ukuran kolom dan penyuntingan sel tetap berfungsi.
- `CopyableText.tsx`, `NoteTodo.tsx` dan `noteEditor.css` menangani format, toolbar, dan umpan balik penyalinan.

## Dependensi baru

Tidak ada. Kontrak API dan skema basis data tetap sama.

## Cara mencoba

1. Di server pengembangan, buat halaman berisi dua tabel. Matikan **… → Lebar penuh**, muat ulang, lalu aktifkan lagi.
2. Atur ukuran kolom tabel pertama. Pilih **Fill space** lalu muat ulang. Pastikan tabel kedua tetap **Compact**. Kembalikan tabel pertama ke **Compact** dan periksa ukuran kolomnya.
3. Sorot teks contoh di sel dan pilih **Teks salin**. Klik ikon di sampingnya dan tempel hasilnya. Ulangi di paragraf dengan sebagian teks tebal. Pilih format yang sama untuk melepasnya.

## Hasil verifikasi

- `make gen` tanpa perubahan berkas turunan. `make test`, `tsc -b --noEmit` dan `make build` lulus.
- Chromium dan WebKit diuji pada lebar 1440, 1280, 900 dan 390 piksel, dengan skema sistem terang dan gelap serta pengurangan gerak. Pada panel 1310 piksel, tabel empat kolom mengisi 1148 piksel dalam mode Fill space.
- Pilihan lebar bertahan setelah muat ulang. Lebar awal kolom manual kembali setelah berganti mode. Karakter khusus tersalin utuh dan penolakan akses clipboard menampilkan status gagal.

## Menyimpang dari permintaan

Tidak ada. Pilihan lebar halaman disimpan lokal agar perubahan tampilan tidak menambah versi catatan.

## Batasan

Teks salin tetap berupa teks biasa, termasuk dalam riwayat dan ekspor. Markdown menyimpan isi tanpa tombol dan pilihan lebar. Vite memperingatkan ukuran modul editor yang dimuat terpisah saat membuka Catatan.

## Data uji

Halaman contoh berawalan `[UJI]` dibuat dan dihapus lewat API di lingkungan pengembangan terpisah.
