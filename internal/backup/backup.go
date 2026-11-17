// Package backup membuat dan merotasi dump PostgreSQL (pg_dump format custom).
package backup

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type File struct {
	Name      string
	Path      string
	SizeBytes int64
	CreatedAt time.Time
}

type Service struct {
	Dir         string
	DatabaseURL string
	KeepDays    int
}

// pgDump mencari pg_dump; launchd memakai PATH minimal, jadi lokasi Homebrew dicek juga.
func pgDump() (string, error) {
	if p, err := exec.LookPath("pg_dump"); err == nil {
		return p, nil
	}
	for _, p := range []string{"/opt/homebrew/opt/postgresql@18/bin/pg_dump", "/opt/homebrew/bin/pg_dump", "/usr/local/bin/pg_dump"} {
		if _, err := os.Stat(p); err == nil {
			return p, nil
		}
	}
	return "", fmt.Errorf("pg_dump tidak ditemukan")
}

// Create membuat backup baru dengan label (mis. "harian", "manual", "sebelum-impor").
func (s *Service) Create(ctx context.Context, label string) (File, error) {
	bin, err := pgDump()
	if err != nil {
		return File{}, err
	}
	if err := os.MkdirAll(s.Dir, 0o755); err != nil {
		return File{}, err
	}
	name := fmt.Sprintf("catatanku-%s-%s.dump", time.Now().Format("20060102-150405"), label)
	path := filepath.Join(s.Dir, name)
	out, err := exec.CommandContext(ctx, bin, "--format=custom", "--no-owner", "--dbname="+s.DatabaseURL, "--file="+path).CombinedOutput()
	if err != nil {
		os.Remove(path)
		return File{}, fmt.Errorf("pg_dump: %v: %s", err, strings.TrimSpace(string(out)))
	}
	st, err := os.Stat(path)
	if err != nil {
		return File{}, err
	}
	return File{Name: name, Path: path, SizeBytes: st.Size(), CreatedAt: st.ModTime()}, nil
}

// List mengembalikan backup, terbaru dulu.
func (s *Service) List() ([]File, error) {
	entries, err := os.ReadDir(s.Dir)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var files []File
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".dump") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		files = append(files, File{Name: e.Name(), Path: filepath.Join(s.Dir, e.Name()), SizeBytes: info.Size(), CreatedAt: info.ModTime()})
	}
	sort.Slice(files, func(i, j int) bool { return files[i].CreatedAt.After(files[j].CreatedAt) })
	return files, nil
}

// HasToday menandakan sudah ada backup harian untuk tanggal hari ini.
func (s *Service) HasToday(now time.Time) bool {
	files, _ := s.List()
	prefix := "catatanku-" + now.Format("20060102") + "-"
	for _, f := range files {
		if strings.HasPrefix(f.Name, prefix) && strings.HasSuffix(f.Name, "-harian.dump") {
			return true
		}
	}
	return false
}

// Prune menghapus backup yang lebih tua dari KeepDays.
func (s *Service) Prune(now time.Time) (int, error) {
	files, err := s.List()
	if err != nil {
		return 0, err
	}
	n := 0
	for _, f := range files {
		if now.Sub(f.CreatedAt) > time.Duration(s.KeepDays)*24*time.Hour {
			if os.Remove(f.Path) == nil {
				n++
			}
		}
	}
	return n, nil
}
