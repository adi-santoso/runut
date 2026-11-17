// Package trash menghapus permanen kegiatan & keputusan yang sudah di-soft delete.
package trash

import (
	"context"
	"time"

	"catatanku/internal/store"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Retention: item di sampah dihapus permanen otomatis setelah selang ini.
const Retention = 30 * 24 * time.Hour

// Purge menghapus permanen satu item yang sudah ada di sampah. Mengembalikan pgx.ErrNoRows bila
// item tidak ada atau belum dihapus.
func Purge(ctx context.Context, q *store.Queries, kind string, id int64) error {
	var n int64
	var err error
	switch kind {
	case "activity":
		n, err = q.PurgeActivity(ctx, id)
		if err == nil && n > 0 {
			err = q.PurgeLinks(ctx, store.PurgeLinksParams{EntityType: store.LinkEntityActivity, Ids: []int64{id}})
		}
	case "decision":
		if err = q.ClearSupersededBy(ctx, &id); err != nil {
			return err
		}
		n, err = q.PurgeDecision(ctx, id)
		if err == nil && n > 0 {
			err = q.PurgeLinks(ctx, store.PurgeLinksParams{EntityType: store.LinkEntityDecision, Ids: []int64{id}})
		}
	default:
		return pgx.ErrNoRows
	}
	if err != nil {
		return err
	}
	if n == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

// PurgeExpired menghapus permanen semua item yang sudah lebih lama dari Retention di sampah.
func PurgeExpired(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	q := store.New(tx)
	items, err := q.ExpiredTrash(ctx, now.Add(-Retention))
	if err != nil {
		return 0, err
	}
	for _, it := range items {
		if err := Purge(ctx, q, it.Kind, it.ID); err != nil {
			return 0, err
		}
	}
	return len(items), tx.Commit(ctx)
}
