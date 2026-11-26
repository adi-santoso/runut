-- name: ListActivities :many
-- Rentang tanggal memakai irisan: kegiatan multi-hari ikut bila rentangnya menyentuh periode.
SELECT a.*, p.name AS project_name, c.name AS category_name,
       activity_span_end(a.id, a.date, a.end_date, a.status, a.completed_at)::date AS span_end
FROM activities a
LEFT JOIN projects p ON p.id = a.project_id
JOIN categories c ON c.id = a.category_id
WHERE a.deleted_at IS NULL
  AND (sqlc.narg(from_date)::date IS NULL OR activity_span_end(a.id, a.date, a.end_date, a.status, a.completed_at) >= sqlc.narg(from_date))
  AND (sqlc.narg(to_date)::date IS NULL OR a.date <= sqlc.narg(to_date))
  AND (sqlc.narg(project_id)::bigint IS NULL OR a.project_id = sqlc.narg(project_id))
  AND (sqlc.narg(category_id)::bigint IS NULL OR a.category_id = sqlc.narg(category_id))
  AND (sqlc.narg(open_only)::bool IS NULL OR (a.status <> 'done') = sqlc.narg(open_only))
  AND (sqlc.narg(person_id)::bigint IS NULL OR EXISTS (
        SELECT 1 FROM activity_people ap WHERE ap.activity_id = a.id AND ap.person_id = sqlc.narg(person_id)))
  AND (sqlc.narg(patterns)::text[] IS NULL OR
       (a.title || ' ' || coalesce(a.notes, '') || ' ' || coalesce(p.name, '')) ILIKE ALL (sqlc.narg(patterns)::text[]))
ORDER BY a.date DESC, a.start_time NULLS LAST, a.id
LIMIT sqlc.arg(lim) OFFSET sqlc.arg(off);

-- name: CreateActivity :one
INSERT INTO activities (date, start_time, end_time, duration_min, project_id, category_id, title, notes,
                        status, priority, deadline, completed_at, tags, source, end_date)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
RETURNING *;

-- name: CreateLink :one
INSERT INTO links (entity_type, entity_id, url, label) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: ListLinks :many
SELECT * FROM links WHERE entity_type = $1 AND entity_id = ANY(sqlc.arg(ids)::bigint[]) ORDER BY id;

-- name: ListPullRequests :many
SELECT pr.*, p.name AS project_name
FROM pull_requests pr
LEFT JOIN projects p ON p.id = pr.project_id
WHERE (sqlc.narg(from_date)::date IS NULL OR pr.review_date >= sqlc.narg(from_date))
  AND (sqlc.narg(to_date)::date IS NULL OR pr.review_date <= sqlc.narg(to_date))
  AND (sqlc.narg(project_id)::bigint IS NULL OR pr.project_id = sqlc.narg(project_id))
  AND (sqlc.narg(result)::review_result IS NULL OR pr.result = sqlc.narg(result))
  AND (sqlc.narg(author)::text IS NULL OR lower(pr.author_login) = lower(sqlc.narg(author)))
  AND (sqlc.narg(min_round)::int IS NULL OR pr.review_round >= sqlc.narg(min_round))
  AND (sqlc.narg(patterns)::text[] IS NULL OR
       (pr.title || ' ' || pr.repo || ' #' || pr.number || ' ' || coalesce(pr.author_login, '') || ' ' ||
        coalesce(pr.notes, '') || ' ' || coalesce(p.name, '')) ILIKE ALL (sqlc.narg(patterns)::text[]))
ORDER BY pr.review_date DESC, pr.id DESC
LIMIT sqlc.arg(lim) OFFSET sqlc.arg(off);

-- name: CountPullRequests :one
SELECT count(*)::int
FROM pull_requests pr
LEFT JOIN projects p ON p.id = pr.project_id
WHERE (sqlc.narg(from_date)::date IS NULL OR pr.review_date >= sqlc.narg(from_date))
  AND (sqlc.narg(to_date)::date IS NULL OR pr.review_date <= sqlc.narg(to_date))
  AND (sqlc.narg(project_id)::bigint IS NULL OR pr.project_id = sqlc.narg(project_id))
  AND (sqlc.narg(result)::review_result IS NULL OR pr.result = sqlc.narg(result))
  AND (sqlc.narg(author)::text IS NULL OR lower(pr.author_login) = lower(sqlc.narg(author)))
  AND (sqlc.narg(min_round)::int IS NULL OR pr.review_round >= sqlc.narg(min_round))
  AND (sqlc.narg(patterns)::text[] IS NULL OR
       (pr.title || ' ' || pr.repo || ' #' || pr.number || ' ' || coalesce(pr.author_login, '') || ' ' ||
        coalesce(pr.notes, '') || ' ' || coalesce(p.name, '')) ILIKE ALL (sqlc.narg(patterns)::text[]));

-- name: InsertImportedPullRequest :one
INSERT INTO pull_requests (repo, number, url, title, author_login, author_person_id, project_id,
                           review_date, result, review_round, my_comment_count, review_minutes, notes)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
ON CONFLICT (repo, number) DO NOTHING
RETURNING id;

-- name: CountRecords :one
SELECT
    (SELECT count(*) FROM activities WHERE deleted_at IS NULL)::int AS activities,
    (SELECT count(*) FROM pull_requests)::int AS pull_requests,
    (SELECT count(*) FROM decisions WHERE deleted_at IS NULL)::int AS decisions,
    coalesce((SELECT min(d) FROM (SELECT min(date) d FROM activities WHERE deleted_at IS NULL UNION ALL SELECT min(review_date) FROM pull_requests) x), current_date)::date AS first_date,
    coalesce((SELECT max(d) FROM (SELECT max(date) d FROM activities WHERE deleted_at IS NULL UNION ALL SELECT max(review_date) FROM pull_requests) x), current_date)::date AS last_date;
