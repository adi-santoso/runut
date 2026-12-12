-- name: ListNotes :many
-- Semua catatan aktif untuk pohon; snippet_src = awal teks polos (dipotong di Go).
WITH RECURSIVE visible AS (
    SELECT n.id, n.parent_id FROM notes n
    WHERE sqlc.narg(project_id)::bigint IS NOT NULL
      AND n.project_id = sqlc.narg(project_id)::bigint AND n.deleted_at IS NULL AND NOT n.is_template
    UNION
    SELECT p.id, p.parent_id FROM notes p JOIN visible v ON v.parent_id = p.id
    WHERE p.deleted_at IS NULL AND NOT p.is_template
)
SELECT n.id, n.parent_id, n.position, n.title, n.icon, n.project_id, n.updated_at, n.is_template, (n.builtin_key IS NOT NULL)::boolean AS is_builtin, n.pinned_at, n.pinned_position, n.opened_at,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children,
       left(n.content_text, 1000)::text AS snippet_src
FROM notes n
WHERE n.deleted_at IS NULL
  AND NOT n.is_template
  AND (sqlc.narg(project_id)::bigint IS NULL OR n.id IN (SELECT id FROM visible))
ORDER BY n.parent_id NULLS FIRST, n.position, n.id;

-- name: GetNote :one
SELECT n.*,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children
FROM notes n
WHERE n.id = $1 AND n.deleted_at IS NULL;

-- name: GetNoteForUpdate :one
SELECT n.*,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children
FROM notes n
WHERE n.id = $1 AND n.deleted_at IS NULL
FOR UPDATE;

-- name: ReplaceNoteRefs :exec
DELETE FROM note_refs WHERE note_id = $1;

-- name: InsertNoteRef :exec
INSERT INTO note_refs (note_id, kind, ref_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING;

-- name: ListNoteBacklinks :many
SELECT n.id, n.parent_id, n.position, n.title, n.icon, n.project_id, n.updated_at, n.is_template, (n.builtin_key IS NOT NULL)::boolean AS is_builtin, n.pinned_at, n.pinned_position, n.opened_at,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children,
       left(n.content_text, 1000)::text AS snippet_src
FROM note_refs r JOIN notes n ON n.id = r.note_id
WHERE r.kind = $1 AND r.ref_id = $2 AND n.deleted_at IS NULL AND NOT n.is_template
  AND NOT (r.kind = 'note' AND r.ref_id = n.id)
ORDER BY n.updated_at DESC, n.id DESC;

-- name: ListMentionSuggestions :many
WITH candidates AS (
    SELECT 'project'::text AS kind, p.id, p.name AS label, 'Project'::text AS sublabel, NULL::text AS icon,
           CASE WHEN lower(p.name) = lower(sqlc.arg(q)::text) THEN 0 ELSE 1 END AS relevance, p.updated_at AS sort_at
    FROM projects p
    WHERE p.archived_at IS NULL AND (sqlc.arg(q)::text = '' OR p.name ILIKE sqlc.arg(pattern)::text OR EXISTS (SELECT 1 FROM project_repos x WHERE x.project_id = p.id AND x.pattern ILIKE sqlc.arg(pattern)::text))
    UNION ALL
    SELECT 'person', pe.id, pe.name, coalesce('@' || nullif(pe.github_login, ''), pe.role, 'Orang'), NULL::text,
           CASE WHEN lower(pe.name) = lower(sqlc.arg(q)::text) THEN 0 ELSE 1 END, pe.updated_at
    FROM people pe
    WHERE pe.active AND (sqlc.arg(q)::text = '' OR pe.name ILIKE sqlc.arg(pattern)::text OR pe.github_login ILIKE sqlc.arg(pattern)::text)
    UNION ALL
    SELECT 'pull_request', pr.id, pr.title, pr.repo || '#' || pr.number || ' · ' || coalesce(pr.result::text, pr.state::text, 'PR'), NULL::text,
           CASE WHEN lower(pr.title) = lower(sqlc.arg(q)::text) THEN 0 ELSE 1 END, pr.updated_at
    FROM pull_requests pr LEFT JOIN projects p ON p.id = pr.project_id
    WHERE (sqlc.arg(q)::text = '' AND pr.review_date >= current_date - 7 OR sqlc.arg(q)::text <> '' AND (pr.title ILIKE sqlc.arg(pattern)::text OR pr.repo ILIKE sqlc.arg(pattern)::text OR pr.number::text ILIKE sqlc.arg(pattern)::text OR coalesce(p.name, '') ILIKE sqlc.arg(pattern)::text))
    UNION ALL
    SELECT 'activity', a.id, a.title, c.name || ' · ' || a.status::text, NULL::text,
           CASE WHEN lower(a.title) = lower(sqlc.arg(q)::text) THEN 0 ELSE 1 END, a.updated_at
    FROM activities a JOIN categories c ON c.id = a.category_id LEFT JOIN projects p ON p.id = a.project_id
    WHERE a.deleted_at IS NULL AND (sqlc.arg(q)::text = '' AND a.status <> 'done' OR sqlc.arg(q)::text <> '' AND (a.title ILIKE sqlc.arg(pattern)::text OR coalesce(a.notes, '') ILIKE sqlc.arg(pattern)::text OR coalesce(p.name, '') ILIKE sqlc.arg(pattern)::text))
    UNION ALL
    SELECT 'decision', d.id, d.title, 'Keputusan teknis' || coalesce(' · ' || p.name, ''), NULL::text,
           CASE WHEN lower(d.title) = lower(sqlc.arg(q)::text) THEN 0 ELSE 1 END, d.updated_at
    FROM decisions d LEFT JOIN projects p ON p.id = d.project_id
    WHERE d.deleted_at IS NULL AND sqlc.arg(q)::text <> '' AND (d.title ILIKE sqlc.arg(pattern)::text OR coalesce(d.context, '') ILIKE sqlc.arg(pattern)::text OR coalesce(p.name, '') ILIKE sqlc.arg(pattern)::text)
    UNION ALL
    SELECT 'note', n.id, coalesce(nullif(n.title, ''), 'Tanpa judul'), 'Catatan', n.icon,
           CASE WHEN lower(n.title) = lower(sqlc.arg(q)::text) THEN 0 ELSE 1 END, n.updated_at
    FROM notes n
    WHERE n.deleted_at IS NULL AND NOT n.is_template AND (sqlc.arg(q)::text = '' OR n.title ILIKE sqlc.arg(pattern)::text OR n.content_text ILIKE sqlc.arg(pattern)::text)
), ranked AS (
    SELECT *, row_number() OVER (PARTITION BY kind ORDER BY relevance, sort_at DESC, id DESC) AS rank FROM candidates
)
SELECT kind, id, label, sublabel, icon FROM ranked
WHERE rank <= 5
ORDER BY relevance, rank, sort_at DESC, kind, id DESC
LIMIT sqlc.arg(lim)::int;

-- name: NoteAncestors :many
-- Leluhur dari akar sampai induk langsung.
WITH RECURSIVE anc AS (
    SELECT p.id, p.parent_id, p.title, p.icon, 1 AS depth
    FROM notes p WHERE p.id = (SELECT x.parent_id FROM notes x WHERE x.id = $1) AND NOT p.is_template
    UNION ALL
    SELECT p.id, p.parent_id, p.title, p.icon, a.depth + 1
    FROM notes p JOIN anc a ON p.id = a.parent_id AND NOT p.is_template
)
SELECT id, title, icon FROM anc ORDER BY depth DESC;

-- name: ListNoteParents :many
-- Peta id → induk catatan aktif (untuk pemeriksa siklus).
SELECT id, parent_id FROM notes WHERE deleted_at IS NULL AND parent_id IS NOT NULL AND NOT is_template;

-- name: ListNoteSiblings :many
-- Saudara aktif di bawah satu induk (NULL = akar), urut posisi, tanpa exclude_id.
SELECT id, position FROM notes
WHERE deleted_at IS NULL
  AND NOT is_template
  AND parent_id IS NOT DISTINCT FROM sqlc.narg(parent_id)::bigint
  AND id <> sqlc.arg(exclude_id)::bigint
ORDER BY position, id;

-- name: InsertNote :one
INSERT INTO notes (parent_id, position, title, icon, content_md, content_text, source, project_id)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id;

-- name: ListNoteTemplates :many
SELECT id, parent_id, position, title, icon, project_id, updated_at, is_template, (builtin_key IS NOT NULL)::boolean AS is_builtin, pinned_at, pinned_position, opened_at,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children,
       left(n.content_text, 1000)::text AS snippet_src
FROM notes n WHERE n.deleted_at IS NULL AND n.is_template
ORDER BY builtin_key NULLS LAST, title, id;

-- name: CreateNoteTemplateCopy :one
INSERT INTO notes (parent_id, position, title, icon, content, content_md, content_text, source, project_id, is_template, cover, md_appendix)
SELECT NULL, (SELECT coalesce(max(position), 0) + 1 FROM notes WHERE is_template), n.title, n.icon, n.content, n.content_md, n.content_text, $2, n.project_id, true, n.cover, n.md_appendix
FROM notes n WHERE n.id = $1 AND n.deleted_at IS NULL AND NOT n.is_template
RETURNING id;

-- name: InsertNoteFromTemplate :one
INSERT INTO notes (parent_id, position, title, icon, content, content_md, content_text, source, project_id, cover, md_appendix)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
RETURNING id;

-- name: GetNoteTemplate :one
SELECT n.*,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children
FROM notes n WHERE n.id = $1 AND n.deleted_at IS NULL AND n.is_template;

-- name: SetNotePinned :execrows
UPDATE notes SET pinned_at = CASE WHEN sqlc.arg(pinned)::bool THEN coalesce(pinned_at, now()) ELSE NULL END,
    pinned_position = CASE WHEN sqlc.arg(pinned)::bool THEN coalesce(pinned_position, (SELECT coalesce(max(pinned_position), 0) + 1 FROM notes WHERE pinned_at IS NOT NULL AND notes.id <> sqlc.arg(id)::bigint)) ELSE NULL END
WHERE id = sqlc.arg(id)::bigint AND deleted_at IS NULL AND NOT is_template;

-- name: SetNotePinnedPosition :execrows
UPDATE notes SET pinned_position = $2 WHERE id = $1 AND pinned_at IS NOT NULL AND deleted_at IS NULL;

-- name: ListPinnedNotes :many
SELECT id, pinned_position FROM notes WHERE pinned_at IS NOT NULL AND deleted_at IS NULL AND NOT is_template ORDER BY pinned_position, id;

-- name: LockNotePinOrder :exec
SELECT pg_advisory_xact_lock(815047321);

-- name: MarkNoteOpened :execrows
UPDATE notes SET opened_at = now() WHERE id = $1 AND deleted_at IS NULL AND NOT is_template;

-- name: ListRecentOpenedNotes :many
SELECT id, parent_id, position, title, icon, project_id, updated_at, is_template, (builtin_key IS NOT NULL)::boolean AS is_builtin, pinned_at, pinned_position, opened_at,
       EXISTS (SELECT 1 FROM notes c WHERE c.parent_id = n.id AND c.deleted_at IS NULL) AS has_children,
       left(content_text, 1000)::text AS snippet_src
FROM notes n WHERE deleted_at IS NULL AND NOT is_template AND opened_at IS NOT NULL
ORDER BY opened_at DESC, id DESC LIMIT $1;

-- name: UpdateNote :execrows
-- Optimistic concurrency: hanya berhasil bila versi cocok. set_* membedakan "tidak dikirim" dari "kosongkan".
UPDATE notes SET
    title        = coalesce(sqlc.narg(title)::text, title),
    icon         = CASE WHEN sqlc.arg(set_icon)::bool THEN sqlc.narg(icon)::text ELSE icon END,
    content      = CASE WHEN sqlc.arg(set_content)::bool THEN sqlc.narg(content)::jsonb ELSE content END,
    content_md   = coalesce(sqlc.narg(content_md)::text, content_md),
    content_text = coalesce(sqlc.narg(content_text)::text, content_text),
    md_appendix  = CASE WHEN sqlc.arg(set_appendix)::bool THEN sqlc.narg(md_appendix)::text ELSE md_appendix END,
    cover        = CASE WHEN sqlc.arg(set_cover)::bool THEN sqlc.narg(cover)::jsonb ELSE cover END,
    project_id   = CASE WHEN sqlc.arg(set_project)::bool THEN sqlc.narg(project_id)::bigint ELSE project_id END,
    is_template  = coalesce(sqlc.narg(is_template)::bool, is_template),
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
