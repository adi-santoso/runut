-- +goose Up
CREATE TABLE uploads (
    id         text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{64}$'),
    filename   text NOT NULL,
    mime       text NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes > 0),
    width      int,
    height     int,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notes ADD COLUMN cover jsonb;

-- +goose Down
ALTER TABLE notes DROP COLUMN cover;
DROP TABLE uploads;
