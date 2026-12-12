package uploads

import (
	"archive/zip"
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func pngBytes(t *testing.T, width, height int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	img.Set(0, 0, color.RGBA{R: 255, A: 255})
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestSaveSniffsImageAndDeduplicatesByContent(t *testing.T) {
	s := Store{Dir: t.TempDir()}
	data := pngBytes(t, 3, 2)
	first, err := s.Save(bytes.NewReader(data), "wrong.txt")
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.Save(bytes.NewReader(data), "same-content.png")
	if err != nil {
		t.Fatal(err)
	}
	if first.ID != second.ID || first.MIME != "image/png" || first.Width == nil || *first.Width != 3 || first.Height == nil || *first.Height != 2 {
		t.Fatalf("metadata tidak sesuai deteksi konten: first=%+v second=%+v", first, second)
	}
	path, err := s.Path(first.ID)
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(path) != first.ID {
		t.Fatalf("path tidak memakai hash kanonis: %s", path)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatal(err)
	}
}

func TestSaveMendeteksiJenisIsiDokumen(t *testing.T) {
	s := Store{Dir: t.TempDir()}
	var z bytes.Buffer
	zw := zip.NewWriter(&z)
	for _, name := range []string{"[Content_Types].xml", "xl/workbook.xml"} {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte("valid"))
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	file, err := s.Save(bytes.NewReader(z.Bytes()), "something.zip")
	if err != nil {
		t.Fatal(err)
	}
	if file.MIME != "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" {
		t.Fatalf("mime xlsx ditentukan dari nama, bukan isi: %s", file.MIME)
	}
}

func TestSaveRejectsSVGUnsupportedAndOversize(t *testing.T) {
	s := Store{Dir: t.TempDir()}
	for _, input := range []struct {
		name string
		data []byte
	}{
		{"diagram.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg"></svg>`)},
		{"app.exe", []byte{0x00, 0x01, 0x02, 0xff}},
	} {
		if _, err := s.Save(bytes.NewReader(input.data), input.name); err == nil {
			t.Errorf("%s diterima", input.name)
		}
	}
	if _, err := s.Save(bytes.NewReader(make([]byte, MaxFileSize+1)), "large.txt"); err != ErrTooLarge {
		t.Fatalf("ukuran di atas batas = %v, mau ErrTooLarge", err)
	}
}

func TestOpenTidakMengikutiSymlink(t *testing.T) {
	s := Store{Dir: t.TempDir()}
	file, err := s.Save(bytes.NewReader(pngBytes(t, 1, 1)), "picture.png")
	if err != nil {
		t.Fatal(err)
	}
	path, err := s.Path(file.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	secret := filepath.Join(t.TempDir(), "secret")
	if err := os.WriteFile(secret, []byte("no-follow"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(secret, path); err != nil {
		t.Fatal(err)
	}
	if f, err := s.Open(file.ID); err == nil {
		f.Close()
		t.Fatal("Open mengikuti symlink")
	}
}

func TestPathKanonisAbsolutDanSaveMenolakHashRusak(t *testing.T) {
	root := filepath.Join(t.TempDir(), "uploads")
	s := Store{Dir: filepath.Join(root, "..", "uploads")}
	data := []byte("isi lampiran")
	file, err := s.Save(strings.NewReader(string(data)), "note.txt")
	if err != nil {
		t.Fatal(err)
	}
	path, err := s.Path(file.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !filepath.IsAbs(path) || filepath.Clean(path) != path {
		t.Fatalf("path tidak kanonis: %q", path)
	}
	if err := os.WriteFile(path, []byte("isi berbeda"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Save(strings.NewReader(string(data)), "note.txt"); err == nil {
		t.Fatal("file hash yang isinya berubah harus ditolak")
	}
}
