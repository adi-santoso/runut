-- +goose Up
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE activity_status AS ENUM ('todo', 'in_progress', 'blocked', 'done');
CREATE TYPE priority_level AS ENUM ('rendah', 'sedang', 'tinggi');
CREATE TYPE decision_status AS ENUM ('proposed', 'accepted', 'superseded');
CREATE TYPE pr_state AS ENUM ('open', 'merged', 'closed');
CREATE TYPE review_result AS ENUM ('approved', 'changes_requested', 'commented');
CREATE TYPE entry_source AS ENUM ('web', 'api', 'claude', 'import');
CREATE TYPE link_entity AS ENUM ('activity', 'decision', 'pull_request');

-- ---------- master data ----------
CREATE TABLE projects (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        text NOT NULL,
    color       text,
    archived_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX projects_name_key ON projects (lower(name));

CREATE TABLE project_repos (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    project_id bigint NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    pattern    text   NOT NULL UNIQUE, -- "owner/repo" atau "owner/prefix*"
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        text    NOT NULL,
    color       text,
    icon        text,
    sort_order  int     NOT NULL DEFAULT 0,
    is_system   boolean NOT NULL DEFAULT false,
    archived_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_name_key ON categories (lower(name));

CREATE TABLE people (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name         text    NOT NULL,
    github_login text,
    role         text,
    active       boolean NOT NULL DEFAULT true,
    notes        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX people_github_login_key ON people (lower(github_login));

CREATE TABLE person_projects (
    person_id  bigint NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    project_id bigint NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    PRIMARY KEY (person_id, project_id)
);

CREATE TABLE settings (
    key        text PRIMARY KEY,
    value      jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- sprint ----------
CREATE TABLE sprints (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    number     int  NOT NULL UNIQUE,
    name       text NOT NULL,
    start_date date NOT NULL,
    end_date   date NOT NULL,
    goal       text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date),
    EXCLUDE USING gist (daterange(start_date, end_date, '[]') WITH &&) DEFERRABLE INITIALLY DEFERRED
);

-- ---------- pencatatan ----------
CREATE TABLE activities (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    date         date            NOT NULL,
    start_time   time,
    end_time     time,
    duration_min int CHECK (duration_min >= 0),
    project_id   bigint REFERENCES projects (id),
    category_id  bigint NOT NULL REFERENCES categories (id),
    title        text            NOT NULL,
    notes        text,
    status       activity_status NOT NULL DEFAULT 'done',
    priority     priority_level,
    deadline     date,
    completed_at timestamptz,
    tags         text[]          NOT NULL DEFAULT '{}',
    source       entry_source    NOT NULL DEFAULT 'api',
    created_at   timestamptz     NOT NULL DEFAULT now(),
    updated_at   timestamptz     NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    CHECK (end_time IS NULL OR start_time IS NULL OR end_time >= start_time)
);
CREATE INDEX activities_date_idx ON activities (date) WHERE deleted_at IS NULL;
CREATE INDEX activities_open_idx ON activities (status) WHERE deleted_at IS NULL AND status <> 'done';

CREATE TABLE activity_people (
    activity_id bigint NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
    person_id   bigint NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    PRIMARY KEY (activity_id, person_id)
);

CREATE TABLE decisions (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    date             date            NOT NULL,
    project_id       bigint REFERENCES projects (id),
    title            text            NOT NULL,
    context          text,
    options          text,
    decision         text,
    rationale        text,
    consequences     text,
    status           decision_status NOT NULL DEFAULT 'accepted',
    superseded_by_id bigint REFERENCES decisions (id),
    source           entry_source    NOT NULL DEFAULT 'api',
    created_at       timestamptz     NOT NULL DEFAULT now(),
    updated_at       timestamptz     NOT NULL DEFAULT now(),
    deleted_at       timestamptz
);
CREATE INDEX decisions_date_idx ON decisions (date) WHERE deleted_at IS NULL;

CREATE TABLE decision_people (
    decision_id bigint NOT NULL REFERENCES decisions (id) ON DELETE CASCADE,
    person_id   bigint NOT NULL REFERENCES people (id) ON DELETE CASCADE,
    PRIMARY KEY (decision_id, person_id)
);

CREATE TABLE links (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entity_type link_entity NOT NULL,
    entity_id   bigint      NOT NULL,
    url         text        NOT NULL,
    label       text,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX links_entity_idx ON links (entity_type, entity_id);

-- ---------- review PR ----------
CREATE TABLE pull_requests (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    repo               text          NOT NULL, -- owner/name
    number             int           NOT NULL,
    url                text          NOT NULL,
    title              text          NOT NULL,
    author_login       text,
    author_person_id   bigint REFERENCES people (id),
    project_id         bigint REFERENCES projects (id),
    project_overridden boolean       NOT NULL DEFAULT false,
    state              pr_state,
    base_ref           text,
    head_ref           text,
    changed_files      int,
    commits_count      int,
    additions          int,
    deletions          int,
    first_review_at    timestamptz,
    review_date        date          NOT NULL, -- tanggal review pertama (WIB)
    result             review_result NOT NULL,
    review_round       int           NOT NULL DEFAULT 1,
    my_comment_count   int           NOT NULL DEFAULT 0,
    review_minutes     int,
    notes              text,
    synced_at          timestamptz,
    created_at         timestamptz   NOT NULL DEFAULT now(),
    updated_at         timestamptz   NOT NULL DEFAULT now(),
    UNIQUE (repo, number)
);
CREATE INDEX pull_requests_review_date_idx ON pull_requests (review_date);

CREATE TABLE pr_reviews (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pr_id            bigint      NOT NULL REFERENCES pull_requests (id) ON DELETE CASCADE,
    github_review_id bigint      NOT NULL UNIQUE,
    state            text        NOT NULL,
    submitted_at     timestamptz NOT NULL,
    comment_count    int         NOT NULL DEFAULT 0
);

CREATE TABLE pr_commits (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pr_id            bigint NOT NULL REFERENCES pull_requests (id) ON DELETE CASCADE,
    sha              text   NOT NULL,
    message_headline text,
    author_login     text,
    committed_at     timestamptz,
    url              text,
    UNIQUE (pr_id, sha)
);

CREATE TABLE sync_runs (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trigger     text        NOT NULL,
    since       date,
    until       date,
    started_at  timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    found       int,
    added       int,
    updated     int,
    error       text
);

-- ---------- data awal ----------
INSERT INTO categories (name, color, icon, sort_order, is_system) VALUES
    ('PR Review',        '#2f5bff', 'git-pull-request', 10,  true),
    ('Keputusan Teknis', '#7c3aed', 'lightbulb',        20,  false),
    ('Analisa',          '#0891b2', 'search',           30,  false),
    ('Coding',           '#16a34a', 'code',             40,  false),
    ('Meeting',          '#ff7a3d', 'users',            50,  false),
    ('1:1/Mentoring',    '#db2777', 'message-circle',   60,  false),
    ('Planning',         '#ca8a04', 'calendar',         70,  false),
    ('Incident/Bug',     '#dc2626', 'triangle-alert',   80,  false),
    ('Arsitektur',       '#4f46e5', 'boxes',            90,  false),
    ('Dokumentasi',      '#64748b', 'file-text',        100, false),
    ('Lainnya',          '#94a3b8', 'circle',           110, false);

INSERT INTO sprints (number, name, start_date, end_date) VALUES
    (11, 'Sprint 11', '2026-10-05', '2026-10-16'),
    (12, 'Sprint 12', '2026-10-19', '2026-10-30'),
    (13, 'Sprint 13', '2026-11-02', '2026-11-13'),
    (14, 'Sprint 14', '2026-11-16', '2026-11-27');

INSERT INTO settings (key, value) VALUES
    ('github_login',     '"adisantoso-konnco"'),
    ('timezone',         '"Asia/Jakarta"'),
    ('sprint_length_days', '14'),
    ('reminder',         '{"enabled": true, "time": "16:30"}'),
    ('github_sync',      '{"enabled": true, "every_hours": 2, "from": "08:00", "to": "19:00"}'),
    ('backup',           '{"time": "03:00", "keep_days": 30}');

-- +goose Down
DROP TABLE sync_runs, pr_commits, pr_reviews, pull_requests, links, decision_people, decisions,
    activity_people, activities, sprints, settings, person_projects, people, categories, project_repos, projects;
DROP TYPE link_entity, entry_source, review_result, pr_state, decision_status, priority_level, activity_status;
