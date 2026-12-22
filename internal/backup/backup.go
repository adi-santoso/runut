// Package backup membuat dan merotasi dump PostgreSQL (pg_dump format custom).
package backup

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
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
	UploadDir   string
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
	name := fmt.Sprintf("runut-%s-%s.dump", time.Now().Format("20060102-150405"), label)
	path := filepath.Join(s.Dir, name)
	out, err := exec.CommandContext(ctx, bin, "--format=custom", "--no-owner", "--dbname="+s.DatabaseURL, "--file="+path).CombinedOutput()
	if err != nil {
		os.Remove(path)
		return File{}, fmt.Errorf("pg_dump: %v: %s", err, strings.TrimSpace(string(out)))
	}
	if s.UploadDir != "" {
		if err := copyUploadFiles(s.UploadDir, filepath.Join(s.Dir, "uploads")); err != nil {
			os.Remove(path)
			return File{}, fmt.Errorf("menyalin upload ke backup: %w", err)
		}
	}
	st, err := os.Stat(path)
	if err != nil {
		return File{}, err
	}
	return File{Name: name, Path: path, SizeBytes: st.Size(), CreatedAt: st.ModTime()}, nil
}

type uploadFile struct {
	id   string
	path string
}

func copyUploadFiles(sourceRoot, backupRoot string) error {
	sources, err := listUploadFiles(sourceRoot)
	if err != nil {
		return err
	}
	if len(sources) == 0 {
		return nil
	}
	if err := ensureNoSymlinkDir(backupRoot); err != nil {
		return err
	}
	for _, src := range sources {
		dir := filepath.Join(backupRoot, src.id[:2])
		if err := ensureNoSymlinkDir(dir); err != nil {
			return fmt.Errorf("folder backup %s: %w", src.id, err)
		}
		dst := filepath.Join(dir, src.id)
		if err := copyUploadFile(src.path, dst, src.id); err != nil {
			return fmt.Errorf("upload %s: %w", src.id, err)
		}
	}
	return nil
}

func listUploadFiles(root string) ([]uploadFile, error) {
	info, err := os.Lstat(root)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return nil, fmt.Errorf("folder upload bukan direktori biasa")
	}
	if err := assertNoSymlinkDirChain(root); err != nil {
		return nil, err
	}
	shards, err := os.ReadDir(root)
	if err != nil {
		return nil, err
	}
	var files []uploadFile
	for _, shard := range shards {
		if !isHashShard(shard.Name()) {
			continue
		}
		shardPath := filepath.Join(root, shard.Name())
		shardInfo, err := os.Lstat(shardPath)
		if err != nil {
			return nil, err
		}
		if !shardInfo.IsDir() || shardInfo.Mode()&os.ModeSymlink != 0 {
			continue
		}
		entries, err := os.ReadDir(shardPath)
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			id := entry.Name()
			if !isUploadID(id) || id[:2] != shard.Name() {
				continue
			}
			path := filepath.Join(shardPath, id)
			st, err := os.Lstat(path)
			if err != nil {
				return nil, err
			}
			if !st.Mode().IsRegular() || st.Mode()&os.ModeSymlink != 0 {
				continue
			}
			files = append(files, uploadFile{id: id, path: path})
		}
	}
	sort.Slice(files, func(i, j int) bool { return files[i].id < files[j].id })
	return files, nil
}

func isUploadID(id string) bool {
	if len(id) != sha256.Size*2 {
		return false
	}
	_, err := hex.DecodeString(id)
	if err != nil {
		return false
	}
	return strings.ToLower(id) == id
}

func isHashShard(shard string) bool {
	if len(shard) != 2 {
		return false
	}
	_, err := hex.DecodeString(shard)
	return err == nil && strings.ToLower(shard) == shard
}

func openNoFollow(path string) (*os.File, error) {
	fd, err := syscall.Open(path, syscall.O_RDONLY|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return nil, err
	}
	f := os.NewFile(uintptr(fd), path)
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, err
	}
	if !st.Mode().IsRegular() {
		f.Close()
		return nil, fmt.Errorf("bukan file biasa")
	}
	return f, nil
}

func copyUploadFile(source, destination, id string) error {
	if st, err := os.Lstat(destination); err == nil {
		if !st.Mode().IsRegular() || st.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("tujuan ada dan bukan file biasa")
		}
		return verifyFileHash(destination, id)
	} else if !os.IsNotExist(err) {
		return err
	}

	src, err := openNoFollow(source)
	if err != nil {
		return fmt.Errorf("membuka sumber: %w", err)
	}
	defer src.Close()
	tmp, err := os.CreateTemp(filepath.Dir(destination), ".upload-*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)
	h := sha256.New()
	if _, err := io.Copy(io.MultiWriter(tmp, h), src); err != nil {
		tmp.Close()
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != id {
		tmp.Close()
		return fmt.Errorf("hash sumber tidak cocok")
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Link(tmpPath, destination); err != nil {
		if os.IsExist(err) {
			return verifyFileHash(destination, id)
		}
		return err
	}
	return nil
}

func verifyFileHash(path, id string) error {
	f, err := openNoFollow(path)
	if err != nil {
		return fmt.Errorf("memeriksa tujuan: %w", err)
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != id {
		return fmt.Errorf("file tujuan ada tetapi hash tidak cocok")
	}
	return nil
}

func ensureNoSymlinkDir(path string) error {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	volume := filepath.VolumeName(absolute)
	current := volume + string(filepath.Separator)
	rel := strings.TrimPrefix(absolute, current)
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		if part == "" {
			continue
		}
		current = filepath.Join(current, part)
		st, err := os.Lstat(current)
		if os.IsNotExist(err) {
			if err := os.Mkdir(current, 0o755); err != nil && !os.IsExist(err) {
				return err
			}
			st, err = os.Lstat(current)
		}
		if err != nil {
			return err
		}
		if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("komponen %s bukan direktori biasa", current)
		}
	}
	return nil
}

func assertNoSymlinkDirChain(path string) error {
	absolute, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	volume := filepath.VolumeName(absolute)
	current := volume + string(filepath.Separator)
	rel := strings.TrimPrefix(absolute, current)
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		if part == "" {
			continue
		}
		current = filepath.Join(current, part)
		st, err := os.Lstat(current)
		if err != nil {
			return err
		}
		if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("komponen %s bukan direktori biasa", current)
		}
	}
	return nil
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
	date := now.Format("20060102") + "-"
	for _, f := range files {
		if !strings.HasSuffix(f.Name, "-harian.dump") {
			continue
		}
		if strings.HasPrefix(f.Name, "runut-"+date) || strings.HasPrefix(f.Name, "catatanku-"+date) {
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
