// Package scheduler menjalankan pekerjaan berkala di dalam proses aplikasi.
package scheduler

import (
	"context"
	"log/slog"
	"time"

	"catatanku/internal/backup"
	"catatanku/internal/prsync"
	"catatanku/internal/sprint"
	"catatanku/internal/store"
	"catatanku/internal/trash"
)

type Scheduler struct {
	Backups *backup.Service
	Sprints *sprint.Service
	Loc     *time.Location
	// BackupAt adalah jam backup harian (HH:MM). Bila aplikasi baru menyala setelah jam itu dan
	// backup hari ini belum ada, backup langsung dibuat.
	BackupAt string
	// Sync GitHub otomatis: Senin–Jumat, antara SyncFrom dan SyncTo, setiap SyncEvery.
	Sync      *prsync.Service
	SyncEvery time.Duration
	SyncFrom  string
	SyncTo    string
	lastSync  time.Time
}

// Run memeriksa jadwal setiap menit sampai ctx selesai.
func (s *Scheduler) Run(ctx context.Context) {
	if runs, err := store.New(s.Sync.Pool).ListSyncRuns(ctx, 1); err == nil && len(runs) > 0 {
		s.lastSync = runs[0].StartedAt
	}
	s.tick(ctx)
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.tick(ctx)
		}
	}
}

func (s *Scheduler) tick(ctx context.Context) {
	now := time.Now().In(s.Loc)
	if now.Format("15:04") >= s.BackupAt && !s.Backups.HasToday(now) {
		if f, err := s.Backups.Create(ctx, "harian"); err != nil {
			slog.Error("backup harian gagal", "err", err)
		} else {
			slog.Info("backup harian dibuat", "file", f.Name)
			if n, _ := s.Backups.Prune(now); n > 0 {
				slog.Info("backup lama dihapus", "jumlah", n)
			}
			if n, err := trash.PurgeExpired(ctx, s.Sync.Pool, time.Now()); err != nil {
				slog.Error("membersihkan sampah gagal", "err", err)
			} else if n > 0 {
				slog.Info("sampah lama dihapus permanen", "jumlah", n)
			}
		}
	}
	hm := now.Format("15:04")
	workday := now.Weekday() != time.Saturday && now.Weekday() != time.Sunday
	if s.Sync != nil && workday && hm >= s.SyncFrom && hm <= s.SyncTo && time.Since(s.lastSync) >= s.SyncEvery {
		s.lastSync = time.Now()
		run, err := s.Sync.Run(ctx, "jadwal", nil, nil)
		if err != nil {
			slog.Error("sync GitHub terjadwal gagal", "err", err)
		} else {
			slog.Info("sync GitHub terjadwal", "ditemukan", deref(run.Found), "baru", deref(run.Added), "diperbarui", deref(run.Updated))
		}
	}

	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if created, err := s.Sprints.EnsureUpTo(ctx, today); err != nil {
		slog.Error("membuat sprint gagal", "err", err)
	} else {
		for _, sp := range created {
			slog.Info("sprint baru dibuat", "nomor", sp.Number)
		}
	}
}

func deref(p *int32) int32 {
	if p == nil {
		return 0
	}
	return *p
}
