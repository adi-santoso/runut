-- +goose Up
ALTER TABLE notes
    ADD COLUMN is_template boolean NOT NULL DEFAULT false,
    ADD COLUMN builtin_key text UNIQUE,
    ADD COLUMN pinned_at timestamptz,
    ADD COLUMN pinned_position double precision,
    ADD COLUMN opened_at timestamptz;

-- Template bawaan aplikasi. Template buatan user tidak memiliki builtin_key.
INSERT INTO notes (position, title, content_md, content_text, source, is_template, builtin_key) VALUES
(1, 'Notulen meeting — {{tanggal}}', E'## Peserta\n\n## Agenda\n\n## Catatan\n\n## Keputusan\n\n## Tindak lanjut\n- [ ] ', 'Peserta Agenda Catatan Keputusan Tindak lanjut', 'api', true, 'notulen'),
(2, '1:1 — {{judul_induk}}', E'## Kabar\n\n## Progres\n\n## Hambatan\n\n## Umpan balik\n\n## Rencana berikutnya', 'Kabar Progres Hambatan Umpan balik Rencana berikutnya', 'api', true, 'satu-satu'),
(3, 'Desain teknis / RFC', E'## Latar belakang\n\n## Tujuan & non-tujuan\n\n## Opsi\n\n## Usulan\n\n## Risiko\n\n## Rencana rilis\n\n## Sprint\n{{sprint}}', 'Latar belakang Tujuan non-tujuan Opsi Usulan Risiko Rencana rilis Sprint', 'api', true, 'rfc'),
(4, 'Analisa insiden — {{tanggal_pendek}}', E'## Ringkasan\n\n## Dampak\n\n## Kronologi\n\n## Akar masalah\n\n## Perbaikan\n\n## Pencegahan', 'Ringkasan Dampak Kronologi Akar masalah Perbaikan Pencegahan', 'api', true, 'insiden'),
(5, 'Catatan harian — {{tanggal}}', E'## Fokus hari ini\n\n## Catatan\n\n## Besok', 'Fokus hari ini Catatan Besok', 'api', true, 'harian')
ON CONFLICT (builtin_key) DO NOTHING;

-- Down menghapus hanya template bawaan. Template buatan pengguna tetap menjadi catatan biasa setelah is_template di-drop.
-- +goose Down
DELETE FROM notes WHERE builtin_key IS NOT NULL;
ALTER TABLE notes
    DROP COLUMN opened_at,
    DROP COLUMN pinned_position,
    DROP COLUMN pinned_at,
    DROP COLUMN builtin_key,
    DROP COLUMN is_template;
