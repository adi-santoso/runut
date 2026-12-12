-- name: Search :many
-- Pencarian global: setiap kata di `patterns` (sudah berbentuk %kata%) harus cocok.
-- note_path = jalur leluhur catatan ("Proyek › Wawawa"), NULL untuk catatan akar.
WITH RECURSIVE note_path AS (
    SELECT n.id, NULL::text AS path, n.parent_id AS up FROM notes n WHERE n.deleted_at IS NULL AND NOT n.is_template
    UNION ALL
    SELECT np.id, coalesce(nullif(p.title, ''), 'Tanpa judul') || coalesce(' › ' || np.path, ''), p.parent_id
    FROM note_path np JOIN notes p ON p.id = np.up AND NOT p.is_template
)
SELECT kind, id, date, title, subtitle, url FROM (
    SELECT 'activity'::text AS kind, a.id, a.date, a.title,
           concat_ws(' · ', p.name, c.name, a.status::text)::text AS subtitle, NULL::text AS url
    FROM activities a
    LEFT JOIN projects p ON p.id = a.project_id
    JOIN categories c ON c.id = a.category_id
    WHERE a.deleted_at IS NULL
      AND (a.title || ' ' || coalesce(a.notes, '') || ' ' || coalesce(p.name, '') || ' ' || c.name)
          ILIKE ALL (sqlc.arg(patterns)::text[])
    UNION ALL
    SELECT 'pull_request', pr.id, pr.review_date, pr.title,
           concat_ws(' · ', coalesce(p.name, pr.repo) || ' #' || pr.number, pr.author_login, pr.result::text)::text,
           pr.url
    FROM pull_requests pr
    LEFT JOIN projects p ON p.id = pr.project_id
    WHERE (pr.title || ' ' || pr.repo || ' #' || pr.number || ' ' || coalesce(pr.author_login, '') || ' ' ||
           coalesce(pr.notes, '') || ' ' || coalesce(p.name, '')) ILIKE ALL (sqlc.arg(patterns)::text[])
    UNION ALL
    SELECT 'decision', d.id, d.date, d.title, concat_ws(' · ', p.name, 'keputusan teknis')::text, NULL::text
    FROM decisions d
    LEFT JOIN projects p ON p.id = d.project_id
    WHERE d.deleted_at IS NULL
      AND (d.title || ' ' || coalesce(d.context, '') || ' ' || coalesce(d.options, '') || ' ' ||
           coalesce(d.decision, '') || ' ' || coalesce(d.rationale, '') || ' ' || coalesce(p.name, ''))
          ILIKE ALL (sqlc.arg(patterns)::text[])
    UNION ALL
    SELECT 'note', n.id, n.updated_at::date, coalesce(nullif(n.title, ''), 'Tanpa judul'),
           coalesce(np.path, 'Catatan')::text,
           NULL::text
    FROM notes n
    LEFT JOIN note_path np ON np.id = n.id AND np.up IS NULL
    WHERE n.deleted_at IS NULL AND NOT n.is_template AND (n.title || ' ' || n.content_text) ILIKE ALL (sqlc.arg(patterns)::text[])
) x
ORDER BY date DESC, id DESC
LIMIT sqlc.arg(lim);

-- name: ListTrash :many
WITH RECURSIVE note_tree AS (
    SELECT n.id AS root_id, n.id AS id, n.deleted_at FROM notes n WHERE n.deleted_at IS NOT NULL
    UNION ALL
    SELECT nt.root_id, c.id, nt.deleted_at FROM note_tree nt JOIN notes c ON c.parent_id = nt.id AND c.deleted_at = nt.deleted_at
)
-- Catatan: hanya akar subpohon yang dihapus; children = jumlah turunan yang ikut terhapus.
SELECT kind, id, date, title, deleted_at, children, icon FROM (
    SELECT 'activity'::text AS kind, id, date, title, deleted_at::timestamptz AS deleted_at, NULL::int AS children, NULL::text AS icon
    FROM activities WHERE deleted_at IS NOT NULL
    UNION ALL
    SELECT 'decision', id, date, title, deleted_at, NULL::int, NULL::text FROM decisions WHERE deleted_at IS NOT NULL
    UNION ALL
    SELECT 'note', n.id, n.updated_at::date, coalesce(nullif(n.title, ''), 'Tanpa judul'), n.deleted_at,
           (SELECT count(*)::int - 1 FROM note_tree nt WHERE nt.root_id = n.id), n.icon
    FROM notes n
    WHERE n.deleted_at IS NOT NULL
      AND (n.parent_id IS NULL
           OR NOT EXISTS (SELECT 1 FROM notes p WHERE p.id = n.parent_id AND p.deleted_at = n.deleted_at))
) x
ORDER BY deleted_at DESC, id DESC;

-- name: PurgeActivity :execrows
DELETE FROM activities WHERE id = $1 AND deleted_at IS NOT NULL;

-- name: PurgeDecision :execrows
DELETE FROM decisions WHERE id = $1 AND deleted_at IS NOT NULL;

-- name: PurgeLinks :exec
DELETE FROM links WHERE entity_type = $1 AND entity_id = ANY(sqlc.arg(ids)::bigint[]);

-- name: ExpiredTrash :many
-- Item sampah yang lebih lama dari batas (untuk dihapus permanen otomatis).
SELECT 'activity'::text AS kind, id FROM activities WHERE deleted_at < sqlc.arg(before)::timestamptz
UNION ALL
SELECT 'decision', id FROM decisions WHERE deleted_at < sqlc.arg(before)::timestamptz
UNION ALL
-- hanya akar subpohon; turunannya ikut terhapus bersama akarnya
SELECT 'note', n.id FROM notes n
WHERE n.deleted_at < sqlc.arg(before)::timestamptz
  AND (n.parent_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM notes p WHERE p.id = n.parent_id AND p.deleted_at = n.deleted_at));

-- name: ListFollowUpPullRequests :many
-- PR yang masih menunggu perbaikan dari author (hasil terakhir saya: request changes, PR belum ditutup).
SELECT pr.*, p.name AS project_name
FROM pull_requests pr
LEFT JOIN projects p ON p.id = pr.project_id
WHERE pr.result = 'changes_requested' AND coalesce(pr.state, 'open') = 'open'
  AND pr.review_date >= sqlc.arg(since)::date
ORDER BY pr.review_date DESC, pr.id DESC;

-- name: ClearSupersededBy :exec
UPDATE decisions SET superseded_by_id = NULL WHERE superseded_by_id = $1;
