package api

import (
	"bytes"
	"context"
	"errors"
	"mime/multipart"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/adi-santoso/runut/internal/uploads"
)

func multipartUpload(t *testing.T, extra bool, contents string) *multipart.Reader {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", "uji.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write([]byte(contents)); err != nil {
		t.Fatal(err)
	}
	if extra {
		if err := writer.WriteField("extra", "ditolak"); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return multipart.NewReader(&body, writer.Boundary())
}

func TestUploadMultipartDanBersihBersih(t *testing.T) {
	s := noteTestServer(t)
	s.UploadDir = t.TempDir()
	files := uploads.Store{Dir: s.UploadDir}
	ctx := context.Background()
	text := "lampiran fixture " + s.UploadDir

	if _, err := s.UploadFile(ctx, UploadFileRequestObject{Body: multipartUpload(t, true, text)}); statusOf(err) != http.StatusBadRequest {
		t.Fatalf("multipart ganda harus ditolak: %v", err)
	}
	id := uploads.HashID([]byte(text))
	if file, err := files.Open(id); !errors.Is(err, os.ErrNotExist) {
		if file != nil {
			file.Close()
		}
		t.Fatalf("hasil multipart yang ditolak tidak boleh tersimpan: %v", err)
	}

	register := func(content string) Upload {
		t.Helper()
		out, err := s.UploadFile(ctx, UploadFileRequestObject{Body: multipartUpload(t, false, content)})
		if err != nil {
			t.Fatal(err)
		}
		row := Upload(out.(UploadFile201JSONResponse))
		t.Cleanup(func() { _, _ = s.q().DeleteUploads(ctx, []string{row.Id}) })
		return row
	}
	linked := register(text)
	unlinked := register(text + " tanpa rujukan")
	versionOnly := register(text + " dari versi lama")
	versionMD := "[Rujukan versi](" + versionOnly.Url + ")"
	noteWithVersion, err := s.CreateNote(ctx, CreateNoteRequestObject{Body: &NoteCreate{
		Title: ptr("[UJI-TES] rujukan versi"), ContentMd: &versionMD,
	}})
	if err != nil {
		t.Fatal(err)
	}
	versionNote := Note(noteWithVersion.(CreateNote201JSONResponse))
	if _, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: versionNote.Id, Body: &NotePatch{
		Version: &versionNote.Version, ContentMd: ptr("Isi baru tanpa lampiran"), Source: ptr(NotePatchSourceApi),
	}}); err != nil {
		t.Fatal(err)
	}
	n := s.testCreate(t, "[UJI-TES] lampiran sampah", nil)
	md := "[Rujukan](" + linked.Url + ")"
	if _, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: &n.Version, ContentMd: &md}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DeleteNote(ctx, DeleteNoteRequestObject{Id: n.Id}); err != nil {
		t.Fatal(err)
	}
	deleted, err := uploads.CleanupUnreferenced(ctx, s.Pool, files, time.Now().Add(25*time.Hour))
	if err != nil || deleted != 1 {
		t.Fatalf("pembersihan = %d, %v; mau satu unggahan tanpa rujukan", deleted, err)
	}
	if f, err := files.Open(linked.Id); err != nil {
		t.Fatalf("lampiran catatan di sampah hilang: %v", err)
	} else {
		f.Close()
	}
	if f, err := files.Open(versionOnly.Id); err != nil {
		t.Fatalf("lampiran versi lama hilang: %v", err)
	} else {
		f.Close()
	}
	if f, err := files.Open(unlinked.Id); !errors.Is(err, os.ErrNotExist) {
		if f != nil {
			f.Close()
		}
		t.Fatalf("berkas tanpa rujukan masih ada: %v", err)
	}
}
