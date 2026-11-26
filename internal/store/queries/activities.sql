-- name: GetActivity :one
SELECT a.*, p.name AS project_name, c.name AS category_name,
       activity_span_end(a.id, a.date, a.end_date, a.status, a.completed_at)::date AS span_end
FROM activities a
LEFT JOIN projects p ON p.id = a.project_id
JOIN categories c ON c.id = a.category_id
WHERE a.id = $1 AND a.deleted_at IS NULL;

-- name: UpdateActivity :one
UPDATE activities SET
    date = $2, start_time = $3, end_time = $4, duration_min = $5, project_id = $6, category_id = $7,
    title = $8, notes = $9, status = $10, priority = $11, deadline = $12, tags = $13, end_date = $14,
    completed_at = CASE WHEN $10::activity_status = 'done' THEN coalesce(completed_at, now()) ELSE NULL END,
    updated_at = now()
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: CompleteActivity :one
UPDATE activities SET status = 'done', completed_at = coalesce(completed_at, now()), updated_at = now()
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteActivity :execrows
UPDATE activities SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL;

-- name: RestoreActivity :execrows
UPDATE activities SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL;

-- name: ListActivityPeople :many
SELECT ap.activity_id, pe.id, pe.name, pe.github_login
FROM activity_people ap JOIN people pe ON pe.id = ap.person_id
WHERE ap.activity_id = ANY(sqlc.arg(ids)::bigint[])
ORDER BY pe.name;

-- name: ClearActivityPeople :exec
DELETE FROM activity_people WHERE activity_id = $1;

-- name: AddActivityPerson :exec
INSERT INTO activity_people (activity_id, person_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: DeleteLinks :exec
DELETE FROM links WHERE entity_type = $1 AND entity_id = $2;

-- name: CountNonPRActivitiesOn :one
SELECT count(*)::int FROM activities WHERE date = $1 AND deleted_at IS NULL;

-- name: ListActivityProgress :many
SELECT * FROM activity_progress WHERE activity_id = ANY(sqlc.arg(ids)::bigint[]) ORDER BY date, id;

-- name: CreateActivityProgress :one
INSERT INTO activity_progress (activity_id, date, note, source) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: UpdateActivityProgress :execrows
UPDATE activity_progress SET date = $3, note = $4 WHERE id = $2 AND activity_id = $1;

-- name: DeleteActivityProgress :execrows
DELETE FROM activity_progress WHERE id = $2 AND activity_id = $1;

-- name: StartActivity :exec
-- Progres pertama pada todo yang belum mulai → otomatis "sedang dikerjakan".
UPDATE activities SET status = 'in_progress', updated_at = now()
WHERE id = $1 AND status = 'todo' AND deleted_at IS NULL;
