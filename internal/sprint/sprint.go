// Package sprint menghitung rentang sprint dan membuat sprint berikutnya secara otomatis.
package sprint

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	LengthDays  = 14 // Senin s/d Minggu pekan kedua
	WorkdaySpan = 11 // Senin s/d Jumat pekan kedua
)

// View adalah sprint plus rentang efektifnya.
type View struct {
	store.Sprint
	// EffectiveEnd: sehari sebelum sprint berikutnya mulai, sehingga akhir pekan ikut sprint ini.
	EffectiveEnd time.Time
	IsCurrent    bool
}

type Service struct {
	Pool *pgxpool.Pool
	Loc  *time.Location
}

func (s *Service) today() time.Time {
	n := time.Now().In(s.Loc)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

func (s *Service) q() *store.Queries { return store.New(s.Pool) }

// List mengembalikan semua sprint (terbaru dulu) dengan rentang efektif.
func (s *Service) List(ctx context.Context) ([]View, error) {
	rows, err := s.q().ListSprints(ctx)
	if err != nil {
		return nil, err
	}
	today := s.today()
	out := make([]View, len(rows))
	for i, r := range rows {
		end := r.StartDate.AddDate(0, 0, LengthDays-1)
		if i > 0 { // rows[i-1] adalah sprint sesudahnya
			end = rows[i-1].StartDate.AddDate(0, 0, -1)
		}
		if end.Before(r.EndDate) {
			end = r.EndDate
		}
		out[i] = View{Sprint: r, EffectiveEnd: end, IsCurrent: !today.Before(r.StartDate) && !today.After(end)}
	}
	return out, nil
}

// ForDate mencari sprint yang rentang efektifnya memuat tanggal tersebut.
func (s *Service) ForDate(ctx context.Context, day time.Time) (View, error) {
	all, err := s.List(ctx)
	if err != nil {
		return View{}, err
	}
	for _, v := range all {
		if !day.Before(v.StartDate) && !day.After(v.EffectiveEnd) {
			return v, nil
		}
	}
	return View{}, pgx.ErrNoRows
}

func (s *Service) Current(ctx context.Context) (View, error) { return s.ForDate(ctx, s.today()) }

func (s *Service) ByNumber(ctx context.Context, number int) (View, error) {
	all, err := s.List(ctx)
	if err != nil {
		return View{}, err
	}
	for _, v := range all {
		if int(v.Number) == number {
			return v, nil
		}
	}
	return View{}, pgx.ErrNoRows
}

// EnsureUpTo membuat sprint baru (nomor +1, tiap 14 hari) sampai tanggal tersebut tercakup.
func (s *Service) EnsureUpTo(ctx context.Context, day time.Time) ([]store.Sprint, error) {
	q := s.q()
	var created []store.Sprint
	for i := 0; i < 52; i++ {
		last, err := q.GetLastSprint(ctx)
		if err != nil {
			return created, err
		}
		next := last.StartDate.AddDate(0, 0, LengthDays)
		if day.Before(next) {
			return created, nil
		}
		sp, err := q.CreateSprint(ctx, store.CreateSprintParams{
			Number:    last.Number + 1,
			Name:      fmt.Sprintf("Sprint %d", last.Number+1),
			StartDate: next,
			EndDate:   next.AddDate(0, 0, WorkdaySpan),
		})
		if err != nil {
			return created, err
		}
		created = append(created, sp)
	}
	return created, errors.New("terlalu banyak sprint dibuat sekaligus")
}

// Update mengubah sprint; bila shift=true dan tanggal selesai bergeser, sprint sesudahnya ikut digeser.
func (s *Service) Update(ctx context.Context, p store.UpdateSprintParams, shift bool) (store.Sprint, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return store.Sprint{}, err
	}
	defer tx.Rollback(ctx)
	q := store.New(tx)
	old, err := q.GetSprint(ctx, p.ID)
	if err != nil {
		return store.Sprint{}, err
	}
	sp, err := q.UpdateSprint(ctx, p)
	if err != nil {
		return store.Sprint{}, err
	}
	if delta := int32(sp.EndDate.Sub(old.EndDate).Hours() / 24); shift && delta != 0 {
		if err := q.ShiftSprintsAfter(ctx, store.ShiftSprintsAfterParams{Days: delta, After: old.StartDate, ExcludeID: sp.ID}); err != nil {
			return store.Sprint{}, err
		}
	}
	return sp, tx.Commit(ctx) // constraint tumpang tindih dicek saat commit (DEFERRABLE)
}
