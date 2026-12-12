-- +goose Up
CREATE TABLE note_refs (
    note_id bigint NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('project', 'person', 'pull_request', 'activity', 'decision', 'note')),
    ref_id bigint NOT NULL CHECK (ref_id > 0),
    PRIMARY KEY (note_id, kind, ref_id)
);
CREATE INDEX note_refs_target_idx ON note_refs (kind, ref_id);

-- Isi ulang relasi dari tautan catatanku:// yang sudah tersimpan di Markdown.
INSERT INTO note_refs (note_id, kind, ref_id)
SELECT DISTINCT n.id, m[1], CASE WHEN pg_input_is_valid(m[2], 'bigint') THEN m[2]::bigint END
FROM notes n
CROSS JOIN LATERAL regexp_matches(n.content_md, '\]\(catatanku://(project|person|pull_request|activity|decision|note)/([0-9]+)\)', 'g') AS m
WHERE pg_input_is_valid(m[2], 'bigint') AND m[2]::bigint > 0
ON CONFLICT DO NOTHING;

-- +goose Down
DROP TABLE note_refs;
