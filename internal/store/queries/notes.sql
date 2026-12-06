-- name: ListNotes :many
-- Semua catatan aktif untuk pohon; snippet_src = awal teks polos (dipotong di Go).
SELECT n.id, n.parent_id, n.position, n.title, n.icon, n.project_id, n.updated_at,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children,
       left(n.content_text, 1000)::text AS snippet_src
FROM notes n
WHERE n.deleted_at IS NULL
ORDER BY n.parent_id NULLS FIRST, n.position, n.id;

-- name: GetNote :one
SELECT n.*,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children
FROM notes n
WHERE n.id = $1 AND n.deleted_at IS NULL;

-- name: NoteAncestors :many
-- Leluhur dari akar sampai induk langsung.
WITH RECURSIVE anc AS (
    SELECT p.id, p.parent_id, p.title, p.icon, 1 AS depth
    FROM notes p WHERE p.id = (SELECT x.parent_id FROM notes x WHERE x.id = $1)
    UNION ALL
    SELECT p.id, p.parent_id, p.title, p.icon, a.depth + 1
    FROM notes p JOIN anc a ON p.id = a.parent_id
)
SELECT id, title, icon FROM anc ORDER BY depth DESC;

-- name: ListNoteParents :many
-- Peta id → induk catatan aktif (untuk pemeriksa siklus).
SELECT id, parent_id FROM notes WHERE deleted_at IS NULL AND parent_id IS NOT NULL;

-- name: ListNoteSiblings :many
-- Saudara aktif di bawah satu induk (NULL = akar), urut posisi, tanpa exclude_id.
SELECT id, position FROM notes
WHERE deleted_at IS NULL
  AND parent_id IS NOT DISTINCT FROM sqlc.narg(parent_id)::bigint
  AND id <> sqlc.arg(exclude_id)::bigint
ORDER BY position, id;

-- name: InsertNote :one
INSERT INTO notes (parent_id, position, title, icon, content_md, content_text, source)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id;

-- name: UpdateNote :execrows
-- Optimistic concurrency: hanya berhasil bila versi cocok. set_* membedakan "tidak dikirim" dari "kosongkan".
UPDATE notes SET
    title        = coalesce(sqlc.narg(title)::text, title),
    icon         = CASE WHEN sqlc.arg(set_icon)::bool THEN sqlc.narg(icon)::text ELSE icon END,
    content      = CASE WHEN sqlc.arg(set_content)::bool THEN sqlc.narg(content)::jsonb ELSE content END,
    content_md   = coalesce(sqlc.narg(content_md)::text, content_md),
    content_text = coalesce(sqlc.narg(content_text)::text, content_text),
    project_id   = CASE WHEN sqlc.arg(set_project)::bool THEN sqlc.narg(project_id)::bigint ELSE project_id END,
    source       = coalesce(sqlc.narg(source)::entry_source, source),
    version      = version + 1,
    updated_at   = now()
WHERE id = sqlc.arg(id)::bigint AND version = sqlc.arg(version)::int AND deleted_at IS NULL;

-- name: MoveNote :execrows
-- Pindah tidak menaikkan version/updated_at: version menjaga isi & judul, jadi editor yang sedang membuka catatan
-- ini tidak mendapat 409 palsu setelah halamannya di-drag di pohon.
UPDATE notes SET parent_id = $2, position = $3
WHERE id = $1 AND deleted_at IS NULL;

-- name: SetNotePosition :exec
UPDATE notes SET position = $2 WHERE id = $1;

-- name: SoftDeleteNoteTree :execrows
-- Seluruh subpohon aktif mendapat deleted_at yang sama (now() konstan dalam satu transaksi).
WITH RECURSIVE t AS (
    SELECT n0.id FROM notes n0 WHERE n0.id = $1 AND n0.deleted_at IS NULL
    UNION ALL
    SELECT c.id FROM notes c JOIN t ON c.parent_id = t.id WHERE c.deleted_at IS NULL
)
UPDATE notes SET deleted_at = now() WHERE notes.id IN (SELECT t.id FROM t);

-- name: DetachNoteFromTrashedParent :exec
-- Dipanggil sebelum pulihkan: bila induknya masih di sampah, catatan jadi akar di posisi paling akhir.
UPDATE notes SET parent_id = NULL,
    position = (SELECT coalesce(max(r.position), 0) + 1 FROM notes r WHERE r.parent_id IS NULL AND r.deleted_at IS NULL)
WHERE notes.id = $1 AND notes.parent_id IN (SELECT p.id FROM notes p WHERE p.deleted_at IS NOT NULL);

-- name: RestoreNoteTree :execrows
-- Memulihkan catatan di sampah beserta turunan yang dihapus bersamaan (deleted_at sama).
WITH RECURSIVE root AS (
    SELECT n0.id, n0.deleted_at FROM notes n0 WHERE n0.id = $1 AND n0.deleted_at IS NOT NULL
), t AS (
    SELECT root.id FROM root
    UNION ALL
    SELECT c.id FROM notes c JOIN t ON c.parent_id = t.id JOIN root r ON c.deleted_at = r.deleted_at
)
UPDATE notes SET deleted_at = NULL WHERE notes.id IN (SELECT t.id FROM t);

-- name: NoteTrashSubtreeIDs :many
-- Subpohon di sampah yang berakar di $1; kosong bila $1 bukan akar subpohon yang dihapus
-- (tidak di sampah, atau induknya ikut terhapus pada saat yang sama).
WITH RECURSIVE root AS (
    SELECT n.id, n.deleted_at FROM notes n
    WHERE n.id = $1 AND n.deleted_at IS NOT NULL
      AND (n.parent_id IS NULL
           OR NOT EXISTS (SELECT 1 FROM notes p WHERE p.id = n.parent_id AND p.deleted_at = n.deleted_at))
), t AS (
    SELECT root.id FROM root
    UNION ALL
    SELECT c.id FROM notes c JOIN t ON c.parent_id = t.id JOIN root r ON c.deleted_at = r.deleted_at
)
SELECT t.id FROM t;

-- name: OrphanNoteChildren :exec
-- Catatan lain (yang dihapus pada waktu berbeda) yang induknya akan dihapus permanen menjadi akar.
UPDATE notes SET parent_id = NULL
WHERE parent_id = ANY(sqlc.arg(ids)::bigint[]) AND NOT (id = ANY(sqlc.arg(ids)::bigint[]));

-- name: PurgeNotes :execrows
DELETE FROM notes WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND deleted_at IS NOT NULL;
