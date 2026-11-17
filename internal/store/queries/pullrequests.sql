-- name: GetPullRequest :one
SELECT pr.*, p.name AS project_name
FROM pull_requests pr LEFT JOIN projects p ON p.id = pr.project_id
WHERE pr.id = $1;

-- name: GetPullRequestByRepoNumber :one
SELECT * FROM pull_requests WHERE repo = $1 AND number = $2;

-- name: UpdatePullRequestManual :one
UPDATE pull_requests SET
    notes              = sqlc.narg(notes),
    review_minutes     = sqlc.narg(review_minutes),
    project_id         = coalesce(sqlc.narg(project_id), project_id),
    project_overridden = project_overridden OR sqlc.narg(project_id)::bigint IS NOT NULL,
    updated_at         = now()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: UpsertPullRequest :one
-- Data dari GitHub. Catatan, durasi manual, dan project yang diubah manual tidak ditimpa.
INSERT INTO pull_requests (repo, number, url, title, author_login, author_person_id, project_id, state, base_ref, head_ref,
                           changed_files, commits_count, additions, deletions, first_review_at, review_date, result,
                           review_round, my_comment_count, synced_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, now())
ON CONFLICT (repo, number) DO UPDATE SET
    url = excluded.url, title = excluded.title, author_login = excluded.author_login,
    author_person_id = coalesce(pull_requests.author_person_id, excluded.author_person_id),
    project_id = CASE WHEN pull_requests.project_overridden THEN pull_requests.project_id ELSE excluded.project_id END,
    state = excluded.state, base_ref = excluded.base_ref, head_ref = excluded.head_ref,
    changed_files = excluded.changed_files, commits_count = excluded.commits_count,
    additions = excluded.additions, deletions = excluded.deletions, first_review_at = excluded.first_review_at,
    review_date = excluded.review_date, result = excluded.result, review_round = excluded.review_round,
    my_comment_count = excluded.my_comment_count, synced_at = now(), updated_at = now()
RETURNING id;

-- name: UpsertPrReview :exec
INSERT INTO pr_reviews (pr_id, github_review_id, state, submitted_at, comment_count) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (github_review_id) DO UPDATE SET state = excluded.state, comment_count = excluded.comment_count;

-- name: UpsertPrCommit :exec
INSERT INTO pr_commits (pr_id, sha, message_headline, author_login, committed_at, url) VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (pr_id, sha) DO UPDATE SET message_headline = excluded.message_headline;

-- name: ListPrReviews :many
SELECT * FROM pr_reviews WHERE pr_id = $1 ORDER BY submitted_at;

-- name: ListPrCommits :many
SELECT * FROM pr_commits WHERE pr_id = $1 ORDER BY committed_at, id;

-- name: CreateSyncRun :one
INSERT INTO sync_runs (trigger, since, until) VALUES ($1, $2, $3) RETURNING *;

-- name: FinishSyncRun :one
UPDATE sync_runs SET finished_at = now(), found = $2, added = $3, updated = $4, error = $5 WHERE id = $1 RETURNING *;

-- name: ListSyncRuns :many
SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT $1;

-- name: LastSuccessfulSync :one
SELECT * FROM sync_runs WHERE finished_at IS NOT NULL AND error IS NULL ORDER BY started_at DESC LIMIT 1;
