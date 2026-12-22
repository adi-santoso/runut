package sprint

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Memakai database catatanku_test (dibuat sekali: createdb catatanku_test).
func testService(t *testing.T) *Service {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = "postgres:///catatanku_test?host=/tmp"
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil || pool.Ping(ctx) != nil {
		t.Skip("database test tidak tersedia")
	}
	t.Cleanup(pool.Close)
	if err := store.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM sprints WHERE number > 14;
		UPDATE sprints SET start_date = '2026-11-16', end_date = '2026-11-27', name = 'Sprint 14' WHERE number = 14`); err != nil {
		t.Fatal(err)
	}
	return &Service{Pool: pool, Loc: time.UTC}
}

func d(s string) time.Time { t, _ := time.Parse("2006-01-02", s); return t }

func TestWeekendBelongsToFinishedSprint(t *testing.T) {
	s := testService(t)
	v, err := s.ForDate(context.Background(), d("2026-11-15")) // Minggu setelah sprint 13
	if err != nil {
		t.Fatal(err)
	}
	if v.Number != 13 || !v.EffectiveEnd.Equal(d("2026-11-15")) {
		t.Fatalf("dapat sprint %d s/d %s, mau 13 s/d 2026-11-15", v.Number, v.EffectiveEnd.Format("2006-01-02"))
	}
}

func TestEnsureUpToCreatesFollowingSprints(t *testing.T) {
	s := testService(t)
	created, err := s.EnsureUpTo(context.Background(), d("2026-12-15"))
	if err != nil {
		t.Fatal(err)
	}
	if len(created) != 2 || created[0].Number != 15 || !created[1].StartDate.Equal(d("2026-12-14")) || !created[1].EndDate.Equal(d("2026-12-25")) {
		t.Fatalf("sprint yang dibuat tidak sesuai: %+v", created)
	}
}

func TestUpdateShiftsFollowingSprints(t *testing.T) {
	s := testService(t)
	ctx := context.Background()
	if _, err := s.EnsureUpTo(ctx, d("2026-12-01")); err != nil {
		t.Fatal(err)
	}
	cur, _ := s.ByNumber(ctx, 14)
	end := d("2026-12-01") // diperpanjang 4 hari
	if _, err := s.Update(ctx, store.UpdateSprintParams{ID: cur.ID, EndDate: &end}, true); err != nil {
		t.Fatal(err)
	}
	next, _ := s.ByNumber(ctx, 15)
	if !next.StartDate.Equal(d("2026-12-04")) {
		t.Fatalf("sprint 15 mulai %s, mau 2026-12-04", next.StartDate.Format("2006-01-02"))
	}
}
