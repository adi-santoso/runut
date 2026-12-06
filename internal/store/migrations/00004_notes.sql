-- +goose Up
-- Catatan: halaman bersarang gaya Notion. Isi = JSON blok editor (NULL bila hanya dari Markdown/API) + Markdown + teks polos.
-- Hapus = soft delete satu subpohon (semua turunan mendapat deleted_at yang sama).
CREATE TABLE notes (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    parent_id    bigint           REFERENCES notes (id),
    position     double precision NOT NULL,
    title        text             NOT NULL DEFAULT '',
    icon         text,
    content      jsonb,
    content_md   text             NOT NULL DEFAULT '',
    content_text text             NOT NULL DEFAULT '',
    project_id   bigint           REFERENCES projects (id),
    version      int              NOT NULL DEFAULT 1,
    source       entry_source     NOT NULL DEFAULT 'api',
    created_at   timestamptz      NOT NULL DEFAULT now(),
    updated_at   timestamptz      NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    CONSTRAINT notes_not_own_parent CHECK (parent_id <> id)
);
CREATE INDEX notes_tree_idx ON notes (parent_id, position) WHERE deleted_at IS NULL;
CREATE INDEX notes_updated_idx ON notes (updated_at DESC) WHERE deleted_at IS NULL;

-- +goose Down
DROP TABLE notes;
