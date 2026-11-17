-- +goose Up
-- Antrean review PR (snapshot dari GitHub, ditimpa tiap refresh). Bukan catatan kerja:
-- tidak dipakai statistik/laporan. Begitu direview, PR masuk pull_requests lewat sync biasa.
CREATE TABLE pr_queue (
    repo              text        NOT NULL,
    number            int         NOT NULL,
    url               text        NOT NULL,
    title             text        NOT NULL,
    author_login      text,
    project_id        bigint REFERENCES projects (id) ON DELETE SET NULL,
    kind              text        NOT NULL CHECK (kind IN ('review', 'updated', 'waiting_author')),
    rereview          boolean     NOT NULL DEFAULT false,
    since             timestamptz NOT NULL, -- diminta sejak / commit baru terakhir / review saya
    additions         int         NOT NULL DEFAULT 0,
    deletions         int         NOT NULL DEFAULT 0,
    changed_files     int         NOT NULL DEFAULT 0,
    new_commits       int         NOT NULL DEFAULT 0,
    my_last_state     text,
    my_last_review_at timestamptz,
    pr_updated_at     timestamptz NOT NULL,
    PRIMARY KEY (repo, number)
);

-- +goose Down
DROP TABLE pr_queue;
