-- name: SnapshotNoteVersion :one
INSERT INTO note_versions (note_id, version, title, icon, cover, content, content_md, content_text, md_appendix, source, reason)
SELECT id, version, title, icon, cover, content, content_md, content_text,
       md_appendix, sqlc.arg(source)::entry_source, sqlc.arg(reason)::text
FROM notes n WHERE id = sqlc.arg(note_id)::bigint AND deleted_at IS NULL
RETURNING id;

-- name: LatestNoteVersionDate :one
SELECT created_at FROM note_versions WHERE note_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1;

-- name: ListNoteVersions :many
SELECT v.id, v.version, v.title, v.created_at, v.source, v.reason, octet_length(v.content_md)::bigint AS size_bytes
FROM note_versions v JOIN notes n ON n.id = v.note_id AND n.deleted_at IS NULL
WHERE v.note_id = $1
ORDER BY v.created_at DESC, v.id DESC;

-- name: GetNoteVersion :one
SELECT v.*, octet_length(v.content_md)::bigint AS size_bytes
FROM note_versions v JOIN notes n ON n.id = v.note_id AND n.deleted_at IS NULL
WHERE v.note_id = $1 AND v.id = $2;

-- name: NoteVersionsForRetention :many
SELECT id, note_id, created_at FROM note_versions ORDER BY note_id, created_at DESC, id DESC;

-- name: DeleteNoteVersions :execrows
DELETE FROM note_versions WHERE id = ANY(sqlc.arg(ids)::bigint[]);
