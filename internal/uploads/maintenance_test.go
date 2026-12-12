package uploads

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestFindReferencedUploadIDs(t *testing.T) {
	contentID := fmt.Sprintf("%064x", 1)
	appendixID := fmt.Sprintf("%064x", 2)
	coverID := fmt.Sprintf("%064x", 3)
	unusedID := fmt.Sprintf("%064x", 4)

	refs := findReferencedUploadIDs([]noteUploadReferences{
		{ContentMD: fmt.Sprintf("![screenshot](/api/v1/uploads/%s/image.png)", contentID)},
		{MDAppendix: fmt.Sprintf("File: [unduh](/api/v1/uploads/%s/report.pdf)", appendixID)},
		{Cover: []byte(fmt.Sprintf(`{"type":"upload","id":"%s","y":45}`, coverID))},
		// Note yang berada di sampah juga masuk ke pemindaian tanpa filter status.
		{ContentMD: fmt.Sprintf("![file](/api/v1/uploads/%s/deleted-note.png)", unusedID), Cover: []byte(`{"type":"gradient","value":"accent"}`)},
		{ContentMD: "/api/v1/uploads/not-a-hash/file.png /api/v1/uploads/ABC/file.png"},
	})
	for _, id := range []string{contentID, appendixID, coverID, unusedID} {
		if _, ok := refs[id]; !ok {
			t.Errorf("referensi %s tidak ditemukan", id)
		}
	}
	if len(refs) != 4 {
		t.Fatalf("ditemukan %d id, ingin 4: %v", len(refs), refs)
	}
}

func TestFindReferencedUploadIDsRequiresUploadCover(t *testing.T) {
	id := fmt.Sprintf("%064x", 8)
	refs := findReferencedUploadIDs([]noteUploadReferences{
		{Cover: []byte(fmt.Sprintf(`{"type":"gradient","id":"%s"}`, id))},
		{Cover: []byte(`not-json`)},
	})
	if len(refs) != 0 {
		t.Fatalf("cover selain upload tidak boleh dihitung: %v", refs)
	}
}

func TestStageUploadRestoreKeepsVerifiedBytes(t *testing.T) {
	root := t.TempDir()
	files := Store{Dir: root}
	content := []byte("isi lampiran yang utuh")
	upload, err := files.Save(strings.NewReader(string(content)), "catatan.txt")
	if err != nil {
		t.Fatal(err)
	}
	path, err := files.Path(upload.ID)
	if err != nil {
		t.Fatal(err)
	}
	staged, exists, err := stageUpload(files, upload.ID)
	if err != nil || !exists {
		t.Fatalf("stageUpload = (%v, %v), err=%v", staged, exists, err)
	}
	if _, err := os.Lstat(path); !os.IsNotExist(err) {
		t.Fatalf("file asal masih ada saat dikarantina, err=%v", err)
	}
	if err := restoreUploads([]stagedUpload{staged}); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(content) {
		t.Fatalf("isi setelah dipulihkan = %q, ingin %q", got, content)
	}
}

func TestStageUploadRejectsChangedHash(t *testing.T) {
	root := t.TempDir()
	files := Store{Dir: root}
	upload, err := files.Save(strings.NewReader("konten awal"), "catatan.txt")
	if err != nil {
		t.Fatal(err)
	}
	path, err := files.Path(upload.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("konten berubah"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := stageUpload(files, upload.ID); err == nil {
		t.Fatal("stageUpload harus menolak file yang hash-nya berubah")
	}
	if _, err := os.Lstat(filepath.Dir(path)); err != nil {
		t.Fatalf("folder upload tidak seharusnya dihapus: %v", err)
	}
}

func TestRestoreUploadPreservesQuarantineOnCollision(t *testing.T) {
	files := Store{Dir: t.TempDir()}
	upload, err := files.Save(strings.NewReader("isi terverifikasi"), "note.txt")
	if err != nil {
		t.Fatal(err)
	}
	path, err := files.Path(upload.ID)
	if err != nil {
		t.Fatal(err)
	}
	entry, exists, err := stageUpload(files, upload.ID)
	if err != nil || !exists {
		t.Fatalf("stageUpload = %v, %v; err=%v", entry, exists, err)
	}
	if err := os.WriteFile(path, []byte("file lain"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := restoreUploads([]stagedUpload{entry}); err == nil {
		t.Fatal("pemulihan harus mengembalikan error saat path bertabrakan")
	}
	if data, err := os.ReadFile(entry.quarantined); err != nil || string(data) != "isi terverifikasi" {
		t.Fatalf("file karantina hilang setelah konflik: data=%q err=%v", data, err)
	}
}
