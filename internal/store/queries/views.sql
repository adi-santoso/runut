-- name: Search :many
-- Pencarian global: setiap kata di `patterns` (sudah berbentuk %kata%) harus cocok.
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
) x
ORDER BY date DESC, id DESC
LIMIT sqlc.arg(lim);

-- name: ListTrash :many
SELECT kind, id, date, title, deleted_at FROM (
    SELECT 'activity'::text AS kind, id, date, title, deleted_at::timestamptz AS deleted_at
    FROM activities WHERE deleted_at IS NOT NULL
    UNION ALL
    SELECT 'decision', id, date, title, deleted_at FROM decisions WHERE deleted_at IS NOT NULL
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
SELECT 'decision', id FROM decisions WHERE deleted_at < sqlc.arg(before)::timestamptz;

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
