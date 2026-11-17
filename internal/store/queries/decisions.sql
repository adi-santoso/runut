-- name: ListDecisions :many
SELECT d.*, p.name AS project_name
FROM decisions d LEFT JOIN projects p ON p.id = d.project_id
WHERE d.deleted_at IS NULL
  AND (sqlc.narg(from_date)::date IS NULL OR d.date >= sqlc.narg(from_date))
  AND (sqlc.narg(to_date)::date IS NULL OR d.date <= sqlc.narg(to_date))
  AND (sqlc.narg(project_id)::bigint IS NULL OR d.project_id = sqlc.narg(project_id))
  AND (sqlc.narg(q)::text IS NULL OR d.title ILIKE '%' || sqlc.narg(q) || '%'
       OR d.context ILIKE '%' || sqlc.narg(q) || '%' OR d.decision ILIKE '%' || sqlc.narg(q) || '%')
ORDER BY d.date DESC, d.id DESC
LIMIT sqlc.arg(lim) OFFSET sqlc.arg(off);

-- name: GetDecision :one
SELECT d.*, p.name AS project_name
FROM decisions d LEFT JOIN projects p ON p.id = d.project_id
WHERE d.id = $1 AND d.deleted_at IS NULL;

-- name: CreateDecision :one
INSERT INTO decisions (date, project_id, title, context, options, decision, rationale, consequences,
                       status, superseded_by_id, source)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
RETURNING *;

-- name: UpdateDecision :one
UPDATE decisions SET
    date = $2, project_id = $3, title = $4, context = $5, options = $6, decision = $7, rationale = $8,
    consequences = $9, status = $10, superseded_by_id = $11, updated_at = now()
WHERE id = $1 AND deleted_at IS NULL
RETURNING *;

-- name: SoftDeleteDecision :execrows
UPDATE decisions SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL;

-- name: RestoreDecision :execrows
UPDATE decisions SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL;

-- name: ListDecisionPeople :many
SELECT dp.decision_id, pe.id, pe.name, pe.github_login
FROM decision_people dp JOIN people pe ON pe.id = dp.person_id
WHERE dp.decision_id = ANY(sqlc.arg(ids)::bigint[])
ORDER BY pe.name;

-- name: ClearDecisionPeople :exec
DELETE FROM decision_people WHERE decision_id = $1;

-- name: AddDecisionPerson :exec
INSERT INTO decision_people (decision_id, person_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;
