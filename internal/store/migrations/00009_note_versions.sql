-- +goose Up
CREATE TABLE note_versions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    note_id bigint NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version > 0),
    title text NOT NULL,
    icon text,
    cover jsonb,
    content jsonb,
    content_md text NOT NULL,
    content_text text NOT NULL,
    md_appendix text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    source entry_source NOT NULL,
    reason text NOT NULL CHECK (reason IN ('auto', 'sebelum_api', 'sebelum_pulih', 'sebelum_timpa'))
);
CREATE INDEX note_versions_note_created_idx ON note_versions (note_id, created_at DESC, id DESC);

-- +goose Down
DROP TABLE note_versions;
