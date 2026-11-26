-- +goose Up
-- Todo yang berjalan beberapa hari: `date` = tanggal mulai, `end_date` = tanggal selesai manual (opsional),
-- plus catatan progres per hari.
ALTER TABLE activities ADD COLUMN end_date date;
ALTER TABLE activities ADD CONSTRAINT activities_end_date_check CHECK (end_date IS NULL OR end_date >= date);

CREATE TABLE activity_progress (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    activity_id bigint       NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
    date        date         NOT NULL,
    note        text         NOT NULL,
    source      entry_source NOT NULL DEFAULT 'api',
    created_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX activity_progress_activity_idx ON activity_progress (activity_id, date);

-- Hari terakhir rentang sebuah kegiatan:
--   end_date bila diisi; yang selesai → tanggal completed_at; yang sedang dikerjakan/terhambat → minimal hari ini;
--   todo yang belum mulai → hari itu saja. Selalu ≥ tanggal mulai dan ≥ tanggal progres terakhir.
-- +goose StatementBegin
CREATE FUNCTION activity_span_end(p_id bigint, p_date date, p_end date, p_status activity_status, p_completed timestamptz)
RETURNS date LANGUAGE sql STABLE AS $$
    SELECT GREATEST(
        p_date,
        CASE
            WHEN p_status = 'done' THEN coalesce(p_end, p_completed::date, p_date)
            WHEN p_status IN ('in_progress', 'blocked') THEN GREATEST(coalesce(p_end, current_date), current_date)
            ELSE coalesce(p_end, p_date)
        END,
        (SELECT max(ap.date) FROM activity_progress ap WHERE ap.activity_id = p_id)
    )
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION activity_span_end;
DROP TABLE activity_progress;
ALTER TABLE activities DROP CONSTRAINT activities_end_date_check;
ALTER TABLE activities DROP COLUMN end_date;
