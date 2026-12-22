// Package scheduler menjalankan pekerjaan berkala di dalam proses aplikasi.
package scheduler

import (
	"context"
	"log/slog"
	"time"

	"github.com/adi-santoso/runut/internal/backup"
	"github.com/adi-santoso/runut/internal/notes"
	"github.com/adi-santoso/runut/internal/prqueue"
	"github.com/adi-santoso/runut/internal/prsync"
	"github.com/adi-santoso/runut/internal/reminder"
	"github.com/adi-santoso/runut/internal/sprint"
	"github.com/adi-santoso/runut/internal/store"
	"github.com/adi-santoso/runut/internal/trash"
	"github.com/adi-santoso/runut/internal/uploads"
)

type Scheduler struct {
	Backups *backup.Service
	Sprints *sprint.Service
	Loc     *time.Location
	// BackupAt adalah jam backup harian (HH:MM). Bila aplikasi baru menyala setelah jam itu dan
	// backup hari ini belum ada, backup langsung dibuat.
	BackupAt  string
	UploadDir string
	// Sync GitHub otomatis: Senin–Jumat, antara SyncFrom dan SyncTo, setiap SyncEvery.
	Sync      *prsync.Service
	SyncEvery time.Duration
	SyncFrom  string
	SyncTo    string
	lastSync  time.Time
	// Antrean review PR: di jam sync yang sama, bila snapshot lebih tua dari QueueEvery.
	Queue      *prqueue.Service
	QueueEvery time.Duration
	lastQueue  time.Time
	// Pengingat sore: notifikasi bila hari kerja itu belum ada catatan selain review PR.
	AppURL            string
	lastReminder      string // tanggal (YYYY-MM-DD) pengingat terakhir dikirim
	lastUploadCleanup string // tanggal (YYYY-MM-DD) pembersihan upload terakhir dicoba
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
	if now.Format("15:04") >= s.BackupAt {
		if !s.Backups.HasToday(now) {
			if f, err := s.Backups.Create(ctx, "harian"); err != nil {
				slog.Error("backup harian gagal", "err", err)
			} else {
				slog.Info("backup harian dibuat", "file", f.Name)
				if err := s.pruneNoteVersions(ctx, now); err != nil {
					slog.Error("membersihkan versi catatan gagal", "err", err)
				}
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
		day := now.Format("2006-01-02")
		if s.UploadDir != "" && s.lastUploadCleanup != day && s.Backups.HasToday(now) {
			s.lastUploadCleanup = day
			n, err := uploads.CleanupUnreferenced(ctx, s.Sync.Pool, uploads.Store{Dir: s.UploadDir}, now)
			if err != nil {
				slog.Error("membersihkan upload yatim gagal", "err", err)
			} else if n > 0 {
				slog.Info("upload yatim dihapus", "jumlah", n)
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

	if s.Queue != nil && workday && hm >= s.SyncFrom && hm <= s.SyncTo {
		if st := s.Queue.Status(ctx); time.Since(s.lastQueue) >= s.QueueEvery && (st.RefreshedAt == nil || time.Since(*st.RefreshedAt) >= s.QueueEvery) {
			s.lastQueue = time.Now()
			if err := s.Queue.Refresh(ctx); err != nil {
				slog.Error("refresh antrean PR gagal", "err", err)
			}
		}
	}

	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if workday && s.lastReminder != now.Format("2006-01-02") {
		s.remind(ctx, now, today)
	}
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

func (s *Scheduler) remind(ctx context.Context, now, today time.Time) {
	q := store.New(s.Sync.Pool)
	set, err := reminder.Load(ctx, q)
	if err != nil || !set.Enabled {
		return
	}
	hm := now.Format("15:04")
	// Hanya dalam 2 jam setelah jam pengingat (mis. laptop baru bangun), supaya tidak muncul malam hari.
	until := now.Add(-2 * time.Hour).Format("15:04")
	if hm < set.Time || until >= set.Time {
		return
	}
	s.lastReminder = now.Format("2006-01-02")
	n, err := q.CountRecordsOn(ctx, today)
	if err != nil || n > 0 {
		return
	}
	if err := reminder.Notify(ctx, "Runut", "Hari ini belum ada catatan selain review PR. Ada meeting, analisa, atau keputusan yang perlu dicatat?",
		s.AppURL+"/?catat=1"); err != nil {
		slog.Error("pengingat sore gagal", "err", err)
	} else {
		slog.Info("pengingat sore dikirim")
	}
}

func (s *Scheduler) pruneNoteVersions(ctx context.Context, now time.Time) error {
	q := store.New(s.Sync.Pool)
	rows, err := q.NoteVersionsForRetention(ctx)
	if err != nil {
		return err
	}
	ordered := make([]notes.SnapshotDate, len(rows))
	for i, row := range rows {
		ordered[i] = notes.SnapshotDate{ID: row.ID, NoteID: row.NoteID, CreatedAt: row.CreatedAt}
	}
	ids := notes.ExpiredVersions(ordered, now, s.Loc)
	if len(ids) == 0 {
		return nil
	}
	_, err = q.DeleteNoteVersions(ctx, ids)
	return err
}
