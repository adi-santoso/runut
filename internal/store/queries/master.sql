-- name: ListProjects :many
SELECT * FROM projects
WHERE (sqlc.arg(include_archived)::bool OR archived_at IS NULL)
ORDER BY lower(name);

-- name: GetProject :one
SELECT * FROM projects WHERE id = $1;

-- name: GetProjectByName :one
SELECT * FROM projects WHERE lower(name) = lower($1);

-- name: CreateProject :one
INSERT INTO projects (name, color) VALUES ($1, $2) RETURNING *;

-- name: UpdateProject :one
UPDATE projects SET
    name        = coalesce(sqlc.narg(name), name),
    color       = coalesce(sqlc.narg(color), color),
    archived_at = CASE WHEN sqlc.narg(archived)::bool IS NULL THEN archived_at
                       WHEN sqlc.narg(archived)::bool THEN coalesce(archived_at, now())
                       ELSE NULL END,
    updated_at  = now()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ListProjectRepos :many
SELECT * FROM project_repos ORDER BY pattern;

-- name: AddProjectRepo :one
INSERT INTO project_repos (project_id, pattern) VALUES ($1, $2)
ON CONFLICT (pattern) DO UPDATE SET project_id = excluded.project_id
RETURNING *;

-- name: DeleteProjectRepo :exec
DELETE FROM project_repos WHERE id = $1 AND project_id = $2;

-- name: ListCategories :many
SELECT * FROM categories
WHERE (sqlc.arg(include_archived)::bool OR archived_at IS NULL)
ORDER BY sort_order, lower(name);

-- name: GetCategoryByName :one
SELECT * FROM categories WHERE lower(name) = lower($1);

-- name: CreateCategory :one
INSERT INTO categories (name, color, icon, sort_order)
VALUES ($1, $2, $3, coalesce(sqlc.narg(sort_order)::int, (SELECT coalesce(max(sort_order), 0) + 10 FROM categories)))
RETURNING *;

-- name: UpdateCategory :one
UPDATE categories SET
    name        = coalesce(sqlc.narg(name), name),
    color       = coalesce(sqlc.narg(color), color),
    icon        = coalesce(sqlc.narg(icon), icon),
    sort_order  = coalesce(sqlc.narg(sort_order), sort_order),
    archived_at = CASE WHEN sqlc.narg(archived)::bool IS NULL OR is_system THEN archived_at
                       WHEN sqlc.narg(archived)::bool THEN coalesce(archived_at, now())
                       ELSE NULL END,
    updated_at  = now()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ListPeople :many
SELECT * FROM people
WHERE (sqlc.arg(include_inactive)::bool OR active)
ORDER BY lower(name);

-- name: CreatePerson :one
INSERT INTO people (name, github_login, role, notes) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: UpdatePerson :one
UPDATE people SET
    name         = coalesce(sqlc.narg(name), name),
    github_login = coalesce(sqlc.narg(github_login), github_login),
    role         = coalesce(sqlc.narg(role), role),
    active       = coalesce(sqlc.narg(active), active),
    notes        = coalesce(sqlc.narg(notes), notes),
    updated_at   = now()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: EnsurePersonByLogin :one
INSERT INTO people (name, github_login) VALUES (sqlc.arg(login)::text, sqlc.arg(login)::text)
ON CONFLICT (lower(github_login)) DO UPDATE SET updated_at = people.updated_at
RETURNING *;

-- name: GetSetting :one
SELECT value FROM settings WHERE key = $1;

-- name: SetSetting :exec
INSERT INTO settings (key, value) VALUES ($1, $2)
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();

-- name: CountRecordsOn :one
-- Catatan selain review PR pada satu tanggal (untuk pengingat sore).
SELECT ((SELECT count(*) FROM activities a WHERE a.date = sqlc.arg(day)::date AND a.deleted_at IS NULL) +
        (SELECT count(*) FROM decisions d WHERE d.date = sqlc.arg(day)::date AND d.deleted_at IS NULL))::int AS n;
