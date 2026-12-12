package backup

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"
)

func realTempDir(t *testing.T) string {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return root
}

func writeUpload(t *testing.T, root string, content []byte) (string, string) {
	t.Helper()
	sum := sha256.Sum256(content)
	id := hex.EncodeToString(sum[:])
	path := filepath.Join(root, id[:2], id)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, content, 0o600); err != nil {
		t.Fatal(err)
	}
	return id, path
}

func TestCopyUploadFilesCreatesImmutableHashCopy(t *testing.T) {
	root := realTempDir(t)
	source := filepath.Join(root, "uploads")
	backup := filepath.Join(root, "backup", "uploads")
	content := []byte("gambar yang diunggah")
	id, _ := writeUpload(t, source, content)

	if err := copyUploadFiles(source, backup); err != nil {
		t.Fatal(err)
	}
	destination := filepath.Join(backup, id[:2], id)
	got, err := os.ReadFile(destination)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(content) {
		t.Fatalf("isi salinan = %q, mau %q", got, content)
	}
	if err := copyUploadFiles(source, backup); err != nil {
		t.Fatalf("salinan hash yang sudah ada harus idempoten: %v", err)
	}
}

func TestCopyUploadFilesRejectsWrongHashWithoutOverwriting(t *testing.T) {
	root := realTempDir(t)
	source := filepath.Join(root, "uploads")
	backup := filepath.Join(root, "backup", "uploads")
	id, _ := writeUpload(t, source, []byte("konten hash valid"))
	destination := filepath.Join(backup, id[:2], id)
	if err := os.MkdirAll(filepath.Dir(destination), 0o755); err != nil {
		t.Fatal(err)
	}
	original := []byte("file backup yang tidak boleh ditimpa")
	if err := os.WriteFile(destination, original, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := copyUploadFiles(source, backup); err == nil {
		t.Fatal("menolak target yang hash-nya salah")
	}
	got, err := os.ReadFile(destination)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(original) {
		t.Fatalf("target berubah: %q", got)
	}
}

func TestCopyUploadFilesDoesNotFollowSymlinks(t *testing.T) {
	root := realTempDir(t)
	source := filepath.Join(root, "uploads")
	backup := filepath.Join(root, "backup", "uploads")
	content := []byte("jangan ikuti symlink")
	sum := sha256.Sum256(content)
	id := hex.EncodeToString(sum[:])
	shard := filepath.Join(source, id[:2])
	if err := os.MkdirAll(shard, 0o755); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(root, "outside")
	if err := os.WriteFile(target, content, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, filepath.Join(shard, id)); err != nil {
		t.Skipf("symlink tidak tersedia: %v", err)
	}
	if err := copyUploadFiles(source, backup); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Lstat(filepath.Join(backup, id[:2], id)); !os.IsNotExist(err) {
		t.Fatalf("symlink sumber seharusnya dilewati, Lstat err=%v", err)
	}

	outsideDir := filepath.Join(root, "outside-dir")
	if err := os.Mkdir(outsideDir, 0o755); err != nil {
		t.Fatal(err)
	}
	destRoot := filepath.Join(root, "backup-symlink", "uploads")
	if err := os.MkdirAll(filepath.Dir(destRoot), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outsideDir, filepath.Join(destRoot, id[:2])); err != nil {
		t.Skipf("symlink tidak tersedia: %v", err)
	}
	if err := os.Remove(filepath.Join(shard, id)); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(shard, id), content, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := copyUploadFiles(source, destRoot); err == nil {
		t.Fatal("menolak folder tujuan berupa symlink")
	}
	entries, err := os.ReadDir(outsideDir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Fatalf("folder di luar backup berubah: %v", entries)
	}
}

func TestCopyUploadFilesRejectsCorruptSource(t *testing.T) {
	root := realTempDir(t)
	source := filepath.Join(root, "uploads")
	backup := filepath.Join(root, "backup", "uploads")
	id, path := writeUpload(t, source, []byte("konten semula"))
	if err := os.WriteFile(path, []byte("konten rusak"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := copyUploadFiles(source, backup); err == nil {
		t.Fatal("menolak sumber dengan hash yang tidak cocok")
	}
	if _, err := os.Lstat(filepath.Join(backup, id[:2], id)); !os.IsNotExist(err) {
		t.Fatalf("file rusak tidak seharusnya disalin, err=%v", err)
	}
}
