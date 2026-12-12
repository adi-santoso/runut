// Package uploads menyimpan berkas berdasarkan hash konten, agar nama tidak pernah menjadi bagian dari jalur disk.
package uploads

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"unicode"
	"unicode/utf8"
)

const (
	MaxFileSize       int64 = 25 << 20
	MaxRequestSize    int64 = MaxFileSize + 1<<20
	MaintenanceLockID int64 = 0x434154415455504C
)

var (
	ErrTooLarge    = errors.New("berkas melebihi batas 25 MB")
	ErrUnsupported = errors.New("jenis berkas tidak didukung")
	ErrInvalidID   = errors.New("id upload tidak valid")
	idPattern      = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

// File berisi metadata upload yang disimpan di database dan dikirim lewat API.
type File struct {
	ID        string
	Filename  string
	MIME      string
	SizeBytes int64
	Width     *int
	Height    *int
	Created   bool
}

// Store menyimpan objek di <Dir>/<dua karakter awal hash>/<hash>.
type Store struct{ Dir string }

// Save membaca maksimal 25 MB, mendeteksi jenis dari isi, membuat hash SHA-256,
// lalu menulis secara atomik. Nama asal hanya metadata; tidak dipakai dalam path.
func (s Store) Save(src io.Reader, filename string) (File, error) {
	data, err := io.ReadAll(io.LimitReader(src, MaxFileSize+1))
	if err != nil {
		return File{}, err
	}
	if int64(len(data)) > MaxFileSize {
		return File{}, ErrTooLarge
	}
	mimeType, width, height, err := detect(data, filename)
	if err != nil {
		return File{}, err
	}
	id := HashID(data)
	path, err := s.Path(id)
	if err != nil {
		return File{}, err
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return File{}, err
	}
	name := safeFilename(filename)
	if st, err := os.Lstat(path); err == nil {
		if !st.Mode().IsRegular() {
			return File{}, fmt.Errorf("berkas hash bukan berkas reguler")
		}
		if err := verifyContent(path, id); err != nil {
			return File{}, err
		}
		return File{ID: id, Filename: name, MIME: mimeType, SizeBytes: int64(len(data)), Width: width, Height: height}, nil
	} else if !os.IsNotExist(err) {
		return File{}, err
	}
	tmp, err := os.CreateTemp(dir, ".upload-*")
	if err != nil {
		return File{}, err
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return File{}, err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return File{}, err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return File{}, err
	}
	if err := tmp.Close(); err != nil {
		return File{}, err
	}
	if err := os.Link(tmpPath, path); err != nil {
		// Concurrent save of identical bytes may already have installed this hash.
		if os.IsExist(err) {
			st, statErr := os.Lstat(path)
			if statErr != nil {
				return File{}, statErr
			}
			if !st.Mode().IsRegular() {
				return File{}, fmt.Errorf("berkas hash bukan berkas reguler")
			}
			if err := verifyContent(path, id); err != nil {
				return File{}, err
			}
			return File{ID: id, Filename: name, MIME: mimeType, SizeBytes: int64(len(data)), Width: width, Height: height}, nil
		}
		return File{}, err
	}
	return File{ID: id, Filename: name, MIME: mimeType, SizeBytes: int64(len(data)), Width: width, Height: height, Created: true}, nil
}

// HashID returns the canonical lowercase SHA-256 identifier for content.
func HashID(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func verifyContent(path, id string) error {
	f, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != id {
		return fmt.Errorf("isi berkas hash tidak cocok")
	}
	return nil
}

// Path membangun jalur kanonis. ID bukan path bebas dan hanya menerima SHA-256 hex lowercase.
func (s Store) Path(id string) (string, error) {
	if !idPattern.MatchString(id) {
		return "", ErrInvalidID
	}
	root, err := filepath.Abs(filepath.Clean(s.Dir))
	if err != nil {
		return "", err
	}
	return filepath.Join(root, id[:2], id), nil
}

// Open membuka berkas reguler tanpa mengikuti symlink.
func (s Store) Open(id string) (*os.File, error) {
	path, err := s.Path(id)
	if err != nil {
		return nil, err
	}
	if st, err := os.Lstat(filepath.Dir(path)); err != nil {
		return nil, err
	} else if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
		return nil, os.ErrNotExist
	}
	f, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return nil, err
	}
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() {
		f.Close()
		if err != nil {
			return nil, err
		}
		return nil, os.ErrNotExist
	}
	return f, nil
}

// Remove menghapus objek pada jalur kanonis dan tidak pernah mengikuti symlink.
func (s Store) Remove(id string) error {
	path, err := s.Path(id)
	if err != nil {
		return err
	}
	if st, err := os.Lstat(path); err != nil {
		return err
	} else if !st.Mode().IsRegular() {
		return fmt.Errorf("objek upload bukan berkas reguler")
	}
	return os.Remove(path)
}

func safeFilename(name string) string {
	name = strings.ReplaceAll(name, `\`, "/")
	name = filepath.Base(name)
	var b strings.Builder
	for _, r := range name {
		if !unicode.IsControl(r) && r != '/' && r != '\\' {
			b.WriteRune(r)
		}
	}
	name = strings.TrimSpace(b.String())
	if name == "" || name == "." {
		return "berkas"
	}
	if len(name) > 240 {
		name = string([]rune(name)[:min(len([]rune(name)), 240)])
	}
	return name
}

func detect(data []byte, filename string) (string, *int, *int, error) {
	if len(data) == 0 {
		return "", nil, nil, ErrUnsupported
	}
	if bytes.Contains(bytes.ToLower(data), []byte("<svg")) {
		return "", nil, nil, ErrUnsupported
	}
	detected := http.DetectContentType(data)
	switch {
	case strings.HasPrefix(detected, "image/png") || strings.HasPrefix(detected, "image/jpeg") || strings.HasPrefix(detected, "image/gif"):
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return "", nil, nil, ErrUnsupported
		}
		return strings.Split(detected, ";")[0], &cfg.Width, &cfg.Height, nil
	case strings.HasPrefix(detected, "image/webp"):
		w, h, err := webpDimensions(data)
		if err != nil {
			return "", nil, nil, ErrUnsupported
		}
		return "image/webp", &w, &h, nil
	case strings.HasPrefix(detected, "application/pdf"):
		return "application/pdf", nil, nil, nil
	case strings.HasPrefix(detected, "application/zip"):
		return zipMIME(data)
	case strings.HasPrefix(detected, "text/plain") || strings.HasPrefix(detected, "text/markdown"):
		if !safeText(data) {
			return "", nil, nil, ErrUnsupported
		}
		ext := strings.ToLower(filepath.Ext(filename))
		switch ext {
		case ".md":
			return "text/markdown; charset=utf-8", nil, nil, nil
		case ".csv":
			return "text/csv; charset=utf-8", nil, nil, nil
		default:
			return "text/plain; charset=utf-8", nil, nil, nil
		}
	default:
		return "", nil, nil, ErrUnsupported
	}
}

func safeText(data []byte) bool {
	if !utf8.Valid(data) {
		return false
	}
	for _, r := range string(data) {
		if unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t' {
			return false
		}
	}
	return true
}

func zipMIME(data []byte) (string, *int, *int, error) {
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", nil, nil, ErrUnsupported
	}
	hasTypes, hasWord, hasExcel, hasSlides := false, false, false, false
	for _, f := range zr.File {
		switch f.Name {
		case "[Content_Types].xml":
			hasTypes = true
		case "word/document.xml":
			hasWord = true
		case "xl/workbook.xml":
			hasExcel = true
		case "ppt/presentation.xml":
			hasSlides = true
		}
	}
	if hasTypes && hasWord {
		return "application/vnd.openxmlformats-officedocument.wordprocessingml.document", nil, nil, nil
	}
	if hasTypes && hasExcel {
		return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nil, nil, nil
	}
	if hasTypes && hasSlides {
		return "application/vnd.openxmlformats-officedocument.presentationml.presentation", nil, nil, nil
	}
	return "application/zip", nil, nil, nil
}

func webpDimensions(data []byte) (int, int, error) {
	if len(data) < 30 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0, ErrUnsupported
	}
	switch string(data[12:16]) {
	case "VP8X":
		w := 1 + int(data[24]) + int(data[25])<<8 + int(data[26])<<16
		h := 1 + int(data[27]) + int(data[28])<<8 + int(data[29])<<16
		return w, h, nil
	case "VP8L":
		if data[20] != 0x2f {
			return 0, 0, ErrUnsupported
		}
		b1, b2, b3, b4 := int(data[21]), int(data[22]), int(data[23]), int(data[24])
		w := 1 + b1 + (b2&0x3f)<<8
		h := 1 + (b2>>6 | b3<<2 | (b4&0x0f)<<10)
		return w, h, nil
	case "VP8 ":
		if data[23] != 0x9d || data[24] != 0x01 || data[25] != 0x2a {
			return 0, 0, ErrUnsupported
		}
		w := int(data[26]) | int(data[27]&0x3f)<<8
		h := int(data[28]) | int(data[29]&0x3f)<<8
		return w, h, nil
	default:
		return 0, 0, ErrUnsupported
	}
}
