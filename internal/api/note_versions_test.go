package api

import (
	"context"
	"testing"
)

func TestNoteVersionLifecycle(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	n := s.testCreate(t, "[UJI-TES] versi", nil)
	in := &NoteAppend{ContentMd: "Satu", Source: ptr(NoteAppendSourceClaude)}
	if _, err := s.AppendNote(ctx, AppendNoteRequestObject{Id: n.Id, Body: in}); err != nil {
		t.Fatal(err)
	}
	update, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{
		Version: ptr(2), Title: ptr("[UJI-TES] ditimpa"), Overwrite: ptr(true),
	}})
	if err != nil {
		t.Fatal(err)
	}
	latest := Note(update.(UpdateNote200JSONResponse))
	response, err := s.ListNoteVersions(ctx, ListNoteVersionsRequestObject{Id: n.Id})
	if err != nil {
		t.Fatal(err)
	}
	versions := response.(ListNoteVersions200JSONResponse)
	if len(versions) != 2 || versions[0].Reason != "sebelum_timpa" || versions[1].Reason != "sebelum_api" {
		t.Fatalf("daftar snapshot: %+v", versions)
	}
	preview, err := s.GetNoteVersion(ctx, GetNoteVersionRequestObject{Id: n.Id, VersionId: versions[0].Id})
	if err != nil {
		t.Fatal(err)
	}
	if val := preview.(GetNoteVersion200JSONResponse); val.ContentMd != "Satu" || val.MdAppendix != "Satu" {
		t.Fatalf("pratinjau salah: %+v", val)
	}
	request := RestoreNoteVersionRequestObject{
		Id: n.Id, VersionId: versions[1].Id, Body: &NoteVersionRestore{Version: latest.Version - 1},
	}
	if _, err := s.RestoreNoteVersion(ctx, request); statusOf(err) != 409 {
		t.Fatalf("pemulihan versi usang: %v", err)
	}
	request.Body.Version = latest.Version
	restored, err := s.RestoreNoteVersion(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	success := restored.(RestoreNoteVersion200JSONResponse)
	if success.Body.ContentMd != "" || success.Body.Version != latest.Version+1 || success.Headers.XUndoVersionId < 1 {
		t.Fatalf("hasil pemulihan: %+v", success)
	}
	request.VersionId = success.Headers.XUndoVersionId
	request.Body.Version = success.Body.Version
	reverted, err := s.RestoreNoteVersion(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	if val := reverted.(RestoreNoteVersion200JSONResponse).Body; val.ContentMd != "Satu" || val.Title != latest.Title {
		t.Fatalf("hasil pembatalan: %+v", val)
	}
}

func TestNoteVersionRestoresCover(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	start := s.testCreate(t, "[UJI-TES] versi sampul", nil)
	cover := &NoteCover{Type: NoteCoverTypeGradient, Value: ptr(Aurora)}
	update, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: start.Id, Body: &NotePatch{
		Version: &start.Version, Cover: NullableNoteCover{Set: true, Value: cover}, Source: ptr(NotePatchSourceWeb),
	}})
	if err != nil {
		t.Fatal(err)
	}
	withCover := Note(update.(UpdateNote200JSONResponse))
	changed, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: start.Id, Body: &NotePatch{
		Version: &withCover.Version, Cover: NullableNoteCover{Set: true}, Source: ptr(NotePatchSourceClaude),
	}})
	if err != nil {
		t.Fatal(err)
	}
	noCover := Note(changed.(UpdateNote200JSONResponse))
	versions, err := s.ListNoteVersions(ctx, ListNoteVersionsRequestObject{Id: start.Id})
	if err != nil {
		t.Fatal(err)
	}
	list := versions.(ListNoteVersions200JSONResponse)
	if len(list) == 0 {
		t.Fatal("versi sampul tidak ditemukan")
	}
	restored, err := s.RestoreNoteVersion(ctx, RestoreNoteVersionRequestObject{
		Id: start.Id, VersionId: list[0].Id, Body: &NoteVersionRestore{Version: noCover.Version},
	})
	if err != nil {
		t.Fatal(err)
	}
	result := restored.(RestoreNoteVersion200JSONResponse).Body.Cover
	if result == nil || result.Value == nil || *result.Value != Aurora {
		t.Fatalf("sampul tidak kembali: %+v", result)
	}
}
