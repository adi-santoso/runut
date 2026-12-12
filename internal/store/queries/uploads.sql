-- name: UpsertUpload :one
INSERT INTO uploads (id, filename, mime, size_bytes, width, height)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (id) DO UPDATE SET id = excluded.id
RETURNING *;

-- name: GetUpload :one
SELECT * FROM uploads WHERE id = $1;

-- name: ListUploadsOlderThan :many
SELECT id FROM uploads
WHERE created_at < sqlc.arg(older_than)::timestamptz
ORDER BY created_at, id;

-- name: ListNoteUploadReferences :many
-- Termasuk catatan aktif maupun di sampah; lampiran dari sampah masih harus dipertahankan.
SELECT content_md, md_appendix, cover FROM notes
UNION ALL
SELECT content_md, md_appendix, cover FROM note_versions;

-- name: DeleteUploads :execrows
DELETE FROM uploads WHERE id = ANY(sqlc.arg(ids)::text[]);
