// Package scheduler menjalankan pekerjaan berkala di dalam proses aplikasi.
package scheduler

import (
	"context"
	"log/slog"
	"time"

	"catatanku/internal/backup"
	"catatanku/internal/sprint"
)

type Scheduler struct {
	Backups *backup.Service
	Sprints *sprint.Service
	Loc     *time.Location
	// BackupAt adalah jam backup harian (HH:MM). Bila aplikasi baru menyala setelah jam itu dan
	// backup hari ini belum ada, backup langsung dibuat.
	BackupAt string
}

// Run memeriksa jadwal setiap menit sampai ctx selesai.
func (s *Scheduler) Run(ctx context.Context) {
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
