-- +goose Up
ALTER TABLE notes ADD COLUMN md_appendix text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE notes DROP COLUMN md_appendix;
