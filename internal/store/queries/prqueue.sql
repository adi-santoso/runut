-- name: ListPrQueue :many
SELECT q.*, p.name AS project_name, pr.id AS pr_id
FROM pr_queue q
LEFT JOIN projects p ON p.id = q.project_id
LEFT JOIN pull_requests pr ON pr.repo = q.repo AND pr.number = q.number
ORDER BY q.since;

-- name: ClearPrQueue :exec
DELETE FROM pr_queue;

-- name: InsertPrQueue :exec
INSERT INTO pr_queue (repo, number, url, title, author_login, project_id, kind, rereview, since,
    additions, deletions, changed_files, new_commits, my_last_state, my_last_review_at, pr_updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16);
