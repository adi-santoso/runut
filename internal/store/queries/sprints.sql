-- name: ListSprints :many
SELECT * FROM sprints ORDER BY number DESC;

-- name: GetSprint :one
SELECT * FROM sprints WHERE id = $1;

-- name: GetSprintByNumber :one
SELECT * FROM sprints WHERE number = $1;

-- name: GetLastSprint :one
SELECT * FROM sprints ORDER BY number DESC LIMIT 1;

-- name: GetSprintForDate :one
-- Rentang efektif: dari start_date sampai sebelum sprint berikutnya mulai.
SELECT * FROM sprints WHERE start_date <= sqlc.arg(day)::date ORDER BY start_date DESC LIMIT 1;

-- name: GetNextSprint :one
SELECT * FROM sprints WHERE start_date > $1 ORDER BY start_date LIMIT 1;

-- name: CreateSprint :one
INSERT INTO sprints (number, name, start_date, end_date, goal) VALUES ($1, $2, $3, $4, $5) RETURNING *;

-- name: UpdateSprint :one
UPDATE sprints SET
    name       = coalesce(sqlc.narg(name), name),
    start_date = coalesce(sqlc.narg(start_date), start_date),
    end_date   = coalesce(sqlc.narg(end_date), end_date),
    goal       = coalesce(sqlc.narg(goal), goal),
    updated_at = now()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ShiftSprintsAfter :exec
-- Geser sprint sesudah tanggal tertentu, dari yang terakhir agar constraint tidak bentrok.
UPDATE sprints SET
    start_date = start_date + sqlc.arg(days)::int,
    end_date   = end_date + sqlc.arg(days)::int,
    updated_at = now()
WHERE start_date > sqlc.arg(after)::date AND id <> sqlc.arg(exclude_id);
