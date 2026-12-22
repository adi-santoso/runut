package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/adi-santoso/runut/internal/notes"
	"github.com/adi-santoso/runut/internal/store"
	"github.com/adi-santoso/runut/internal/trash"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestNullableInt64MembedakanNullDariTidakDikirim(t *testing.T) {
	var p NotePatch
	for body, want := range map[string]NullableInt64{
		`{"version":1}`:                   {},
		`{"version":1,"project_id":null}`: {Set: true},
		`{"version":1,"project_id":7}`:    {Set: true, Value: ptr(int64(7))},
	} {
		p = NotePatch{}
		if err := json.Unmarshal([]byte(body), &p); err != nil {
			t.Fatal(err)
		}
		if p.ProjectId.Set != want.Set || (p.ProjectId.Value == nil) != (want.Value == nil) ||
			(want.Value != nil && *p.ProjectId.Value != *want.Value) {
			t.Errorf("%s → %+v, mau %+v", body, p.ProjectId, want)
		}
	}
}

func TestTemplateTidakMunculDiPencarian(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	token := "template-search-regression-3b-unique"
	title := "[UJI-TES] " + token
	created, err := s.CreateNote(ctx, CreateNoteRequestObject{Body: &NoteCreate{Title: &title}})
	if err != nil {
		t.Fatal(err)
	}
	note := Note(created.(CreateNote201JSONResponse))
	t.Cleanup(func() { _, _ = s.DeleteNote(ctx, DeleteNoteRequestObject{Id: note.Id}) })
	tplResult, err := s.MakeNoteTemplate(ctx, MakeNoteTemplateRequestObject{Id: note.Id})
	if err != nil {
		t.Fatal(err)
	}
	tpl := Note(tplResult.(MakeNoteTemplate200JSONResponse))
	t.Cleanup(func() { _, _ = s.DeleteNote(ctx, DeleteNoteRequestObject{Id: tpl.Id}) })
	result, err := s.Search(ctx, SearchRequestObject{Params: SearchParams{Q: token}})
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range result.(Search200JSONResponse) {
		if item.Kind == SearchResultKindNote && item.Id == tpl.Id {
			t.Fatalf("template muncul di hasil pencarian: %+v", item)
		}
	}
}

func TestNoteRefsTersinkronSaatBuatDanUbah(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	md := "Tautan [catatan](catatanku://note/987654321) dan [PR](catatanku://pull_request/42)"
	needle := "mention-suggestion-2a-test"
	title := "[UJI-TES] " + needle
	created, err := s.CreateNote(ctx, CreateNoteRequestObject{Body: &NoteCreate{Title: &title, ContentMd: &md}})
	if err != nil {
		t.Fatal(err)
	}
	n := Note(created.(CreateNote201JSONResponse))
	prBacklinks, err := s.ListNoteBacklinks(ctx, ListNoteBacklinksRequestObject{Params: ListNoteBacklinksParams{Kind: MentionKindPullRequest, Id: 42}})
	if err != nil {
		t.Fatal(err)
	}
	if got := prBacklinks.(ListNoteBacklinks200JSONResponse); len(got) != 1 || got[0].Id != n.Id {
		t.Fatalf("backlinks PR = %+v, mau catatan %d", got, n.Id)
	}
	linkMD := "[halaman](runut://note/" + fmt.Sprint(n.Id) + ")"
	linkTitle := "[UJI-TES] backlink"
	linked, err := s.CreateNote(ctx, CreateNoteRequestObject{Body: &NoteCreate{Title: &linkTitle, ContentMd: &linkMD}})
	if err != nil {
		t.Fatal(err)
	}
	linkedNote := Note(linked.(CreateNote201JSONResponse))
	if len(linkedNote.Backlinks) != 0 {
		t.Fatalf("catatan baru tak semestinya punya backlink: %+v", linkedNote.Backlinks)
	}
	noteBacklinks, err := s.ListNoteBacklinks(ctx, ListNoteBacklinksRequestObject{Params: ListNoteBacklinksParams{Kind: MentionKindNote, Id: n.Id}})
	if err != nil {
		t.Fatal(err)
	}
	if got := noteBacklinks.(ListNoteBacklinks200JSONResponse); len(got) != 1 || got[0].Id != linkedNote.Id {
		t.Fatalf("backlinks catatan = %+v, mau catatan %d", got, linkedNote.Id)
	}
	empty, err := s.ListNoteMentionSuggestions(ctx, ListNoteMentionSuggestionsRequestObject{Params: ListNoteMentionSuggestionsParams{}})
	if err != nil {
		t.Fatalf("saran kosong gagal: %v, %v", empty, err)
	}
	filtered, err := s.ListNoteMentionSuggestions(ctx, ListNoteMentionSuggestionsRequestObject{Params: ListNoteMentionSuggestionsParams{Q: &needle}})
	if err != nil {
		t.Fatal(err)
	}
	suggestions := filtered.(ListNoteMentionSuggestions200JSONResponse)
	if len(suggestions) != 1 || suggestions[0].Kind != MentionKindNote || suggestions[0].Id != n.Id {
		t.Fatalf("saran tersaring = %+v, mau catatan %d", suggestions, n.Id)
	}
	var count int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM note_refs WHERE note_id=$1`, n.Id).Scan(&count); err != nil || count != 2 {
		t.Fatalf("refs setelah create = %d, err=%v; mau 2", count, err)
	}
	updatedMD := "[PR](catatanku://pull_request/43)"
	updated, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: &n.Version, ContentMd: &updatedMD}})
	if err != nil {
		t.Fatal(err)
	}
	var oldCount int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM note_refs WHERE note_id=$1 AND ref_id=42`, n.Id).Scan(&oldCount); err != nil || oldCount != 0 {
		t.Fatalf("ref lama masih ada (%d), err=%v", oldCount, err)
	}
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM note_refs WHERE note_id=$1 AND kind='pull_request' AND ref_id=43`, n.Id).Scan(&count); err != nil || count != 1 {
		t.Fatalf("refs setelah patch = %d, err=%v; respons=%+v", count, err, updated)
	}
}

func TestAppendNoteMenjagaKontenRefsDanVersi(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	n := s.testCreate(t, "[UJI-TES] appendix blocks", nil)
	base := "Isi asli"
	text := base
	blocks := []map[string]interface{}{{"type": "paragraph", "content": []interface{}{map[string]interface{}{"type": "text", "text": base}}}}
	updated, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: &n.Version, Content: &blocks, ContentMd: &base, ContentText: &text}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(updated.(UpdateNote200JSONResponse))
	part1 := "## Tambahan A\n\n[keputusan](catatanku://decision/9234567)"
	first, err := s.AppendNote(ctx, AppendNoteRequestObject{Id: n.Id, Body: &NoteAppend{ContentMd: part1, Source: ptr(NoteAppendSourceClaude)}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(first.(AppendNote200JSONResponse))
	if n.Version != 3 || n.Content == nil || len(*n.Content) != 1 || n.MdAppendix != part1 || !strings.Contains(n.ContentMd, part1) || !strings.Contains(n.Snippet, "Isi asli") {
		t.Fatalf("hasil append pertama tidak sesuai: %+v", n)
	}
	part2 := "Baris tambahan B"
	second, err := s.AppendNote(ctx, AppendNoteRequestObject{Id: n.Id, Body: &NoteAppend{ContentMd: part2}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(second.(AppendNote200JSONResponse))
	if n.Version != 4 || !strings.Contains(n.MdAppendix, part1) || !strings.HasSuffix(n.MdAppendix, part2) {
		t.Fatalf("append kedua tidak berurutan: %+v", n)
	}
	third, err := s.AppendNote(ctx, AppendNoteRequestObject{Id: n.Id, Body: &NoteAppend{ContentMd: part2}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(third.(AppendNote200JSONResponse))
	if n.Version != 5 || strings.Count(n.MdAppendix, part2) != 2 || strings.Count(n.ContentMd, part2) != 2 {
		t.Fatalf("append berulang harus dipertahankan persis: %+v", n)
	}
	backlinks, err := s.ListNoteBacklinks(ctx, ListNoteBacklinksRequestObject{Params: ListNoteBacklinksParams{Kind: MentionKindDecision, Id: 9234567}})
	if err != nil {
		t.Fatal(err)
	}
	if got := backlinks.(ListNoteBacklinks200JSONResponse); len(got) != 1 || got[0].Id != n.Id {
		t.Fatalf("refs dari append tidak tersinkron: %+v", got)
	}

	mdOnly := "Markdown dari API"
	created, err := s.CreateNote(ctx, CreateNoteRequestObject{Body: &NoteCreate{Title: ptr("[UJI-TES] appendix null blocks"), ContentMd: &mdOnly}})
	if err != nil {
		t.Fatal(err)
	}
	markdownNote := Note(created.(CreateNote201JSONResponse))
	appended, err := s.AppendNote(ctx, AppendNoteRequestObject{Id: markdownNote.Id, Body: &NoteAppend{ContentMd: "Catatan API"}})
	if err != nil {
		t.Fatal(err)
	}
	if got := Note(appended.(AppendNote200JSONResponse)); got.Content != nil || got.MdAppendix != "Catatan API" || !strings.Contains(got.ContentMd, mdOnly) {
		t.Fatalf("append mengubah representasi null content: %+v", got)
	}
}

func TestPatchMenjagaAtauMenggabungAppendixSecaraAtomik(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	n := s.testCreate(t, "[UJI-TES] patch appendix", nil)
	app, err := s.AppendNote(ctx, AppendNoteRequestObject{Id: n.Id, Body: &NoteAppend{ContentMd: "Dari Claude"}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(app.(AppendNote200JSONResponse))
	base := "Isi lokal baru"
	clientText := "Isi lokal baru"
	blocks := []map[string]interface{}{{"type": "paragraph"}}
	patched, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: &n.Version, Content: &blocks, ContentMd: &base, ContentText: &clientText}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(patched.(UpdateNote200JSONResponse))
	if n.MdAppendix != "Dari Claude" || !strings.Contains(n.ContentMd, "Isi lokal baru\n\nDari Claude") || !strings.Contains(n.Snippet, "Dari Claude") {
		t.Fatalf("PATCH menimpa appendix: %+v", n)
	}
	mergedMD := appendMarkdown(base, n.MdAppendix)
	mergedText := notes.MarkdownToText(mergedMD)
	staleVersion := n.Version - 1
	merge := true
	_, err = s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: &staleVersion, Content: &blocks, ContentMd: &mergedMD, ContentText: &mergedText, MergeAppendix: &merge}})
	if statusOf(err) != http.StatusConflict {
		t.Fatalf("PATCH merge berversi lama = %v, mau 409", err)
	}
	now, err := s.GetNote(ctx, GetNoteRequestObject{Id: n.Id})
	if err != nil || Note(now.(GetNote200JSONResponse)).MdAppendix != "Dari Claude" {
		t.Fatalf("409 seharusnya menjaga appendix: %+v, %v", now, err)
	}
	n = Note(now.(GetNote200JSONResponse))
	merged, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: &n.Version, Content: &blocks, ContentMd: &mergedMD, ContentText: &mergedText, MergeAppendix: &merge}})
	if err != nil {
		t.Fatal(err)
	}
	n = Note(merged.(UpdateNote200JSONResponse))
	stored, readErr := s.q().GetNote(ctx, n.Id)
	if n.MdAppendix != "" || n.ContentMd != mergedMD || readErr != nil || stored.ContentText != mergedText {
		t.Fatalf("merge appendix gagal / terduplikasi: %+v", n)
	}
}

func TestNoteProjectDiwariskanDanFilterMempertahankanInduk(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	createdProject, err := s.CreateProject(ctx, CreateProjectRequestObject{Body: &ProjectInput{Name: "[UJI-TES] Catatan filter " + time.Now().Format("150405.000")}})
	if err != nil {
		t.Fatal(err)
	}
	project := Project(createdProject.(CreateProject201JSONResponse))
	projectID := project.Id
	t.Cleanup(func() {
		archived := true
		_, _ = s.UpdateProject(ctx, UpdateProjectRequestObject{Id: projectID, Body: &ProjectPatch{Archived: &archived}})
	})
	root := s.testCreate(t, "[UJI-TES] project root", nil)
	title := root.Title
	_, err = s.UpdateNote(ctx, UpdateNoteRequestObject{Id: root.Id, Body: &NotePatch{Version: &root.Version, Title: &title, ProjectId: NullableInt64{Set: true, Value: &projectID}}})
	if err != nil {
		t.Fatal(err)
	}
	child := s.testCreate(t, "[UJI-TES] inherited project", &root.Id)
	if child.ProjectId == nil || *child.ProjectId != projectID {
		t.Fatalf("project anak tidak diwariskan: %+v", child.ProjectId)
	}
	other := s.testCreate(t, "[UJI-TES] project unrelated", nil)
	filtered, err := s.ListNotes(ctx, ListNotesRequestObject{Params: ListNotesParams{ProjectId: &projectID}})
	if err != nil {
		t.Fatal(err)
	}
	items := filtered.(ListNotes200JSONResponse).Items
	seen := map[int64]bool{}
	for _, item := range items {
		seen[item.Id] = true
	}
	if !seen[root.Id] || !seen[child.Id] || seen[other.Id] {
		t.Fatalf("filter project tidak mengikutkan induk & anak: %+v", items)
	}
}

func ptr[T any](v T) *T { return &v }

// Server uji memakai database test (TEST_DATABASE_URL / catatanku_test); dilewati bila tidak tersedia.
func noteTestServer(t *testing.T) *Server {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = "postgres:///catatanku_test?host=/tmp"
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil || pool.Ping(ctx) != nil {
		t.Skip("database test tidak tersedia")
	}
	t.Cleanup(pool.Close)
	if err := store.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	clean := func() {
		// Lepas relasi induk dulu, lalu hapus semua catatan uji (hanya di database test).
		_, _ = pool.Exec(ctx, `UPDATE notes SET parent_id = NULL WHERE title LIKE '[UJI-TES]%'`)
		_, _ = pool.Exec(ctx, `DELETE FROM notes WHERE title LIKE '[UJI-TES]%'`)
	}
	clean()
	t.Cleanup(clean)
	return &Server{Pool: pool, Loc: time.UTC}
}

func (s *Server) testCreate(t *testing.T, title string, parent *int64) Note {
	t.Helper()
	r, err := s.CreateNote(context.Background(), CreateNoteRequestObject{Body: &NoteCreate{Title: &title, ParentId: parent}})
	if err != nil {
		t.Fatal(err)
	}
	return Note(r.(CreateNote201JSONResponse))
}

func statusOf(err error) int {
	var he *httpError
	if errors.As(err, &he) {
		return he.status
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return http.StatusNotFound
	}
	return 0
}

func (s *Server) testTrashIDs(t *testing.T) map[int64]TrashItem {
	t.Helper()
	r, err := s.ListTrash(context.Background(), ListTrashRequestObject{})
	if err != nil {
		t.Fatal(err)
	}
	out := map[int64]TrashItem{}
	for _, it := range r.(ListTrash200JSONResponse) {
		if it.Kind == TrashItemKindNote && strings.HasPrefix(it.Title, "[UJI-TES]") {
			out[it.Id] = it
		}
	}
	return out
}

func TestCatatanPohonSampahDanVersi(t *testing.T) {
	s := noteTestServer(t)
	ctx := context.Background()
	root := s.testCreate(t, "[UJI-TES] akar", nil)
	a := s.testCreate(t, "[UJI-TES] a", &root.Id)
	b := s.testCreate(t, "[UJI-TES] b", &root.Id)
	g := s.testCreate(t, "[UJI-TES] cucu", &a.Id)

	// siklus ditolak (400), induk tidak ada ditolak
	if _, err := s.MoveNote(ctx, MoveNoteRequestObject{Id: root.Id, Body: &NoteMove{ParentId: &g.Id}}); statusOf(err) != 400 {
		t.Fatalf("siklus: %v", err)
	}
	if _, err := s.MoveNote(ctx, MoveNoteRequestObject{Id: root.Id, Body: &NoteMove{ParentId: &root.Id}}); statusOf(err) != 400 {
		t.Fatalf("ke diri sendiri: %v", err)
	}

	// before_id: b dipindah ke sebelum a
	if _, err := s.MoveNote(ctx, MoveNoteRequestObject{Id: b.Id, Body: &NoteMove{ParentId: &root.Id, BeforeId: &a.Id}}); err != nil {
		t.Fatal(err)
	}
	gr, _ := s.GetNote(ctx, GetNoteRequestObject{Id: b.Id})
	ga, _ := s.GetNote(ctx, GetNoteRequestObject{Id: a.Id})
	if nb, na := Note(gr.(GetNote200JSONResponse)), Note(ga.(GetNote200JSONResponse)); nb.Position >= na.Position || nb.Version != 1 {
		t.Fatalf("urutan/versi setelah pindah: b=%v/v%d a=%v", nb.Position, nb.Version, na.Position)
	}

	// versi salah → 409; Markdown saja → content NULL + content_text dari server
	md := "# Judul\n- [x] **tebal** kata"
	if _, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: ptr(99), ContentMd: &md}}); statusOf(err) != 409 {
		t.Fatalf("mau 409, dapat %v", err)
	}
	ur, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: ptr(1), ContentMd: &md}})
	if err != nil {
		t.Fatal(err)
	}
	un := Note(ur.(UpdateNote200JSONResponse))
	if un.Content != nil || un.Version != 2 || un.Snippet != "Judul tebal kata" {
		t.Fatalf("hasil patch markdown: %+v", un)
	}
	// content tanpa content_text → 400
	blocks := []map[string]interface{}{{"type": "paragraph"}}
	if _, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: ptr(2), Content: &blocks, ContentMd: &md}}); statusOf(err) != 400 {
		t.Fatalf("mau 400, dapat %v", err)
	}
	// tanpa perubahan → versi tetap
	nr, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: ptr(2)}})
	if err != nil || Note(nr.(UpdateNote200JSONResponse)).Version != 2 {
		t.Fatalf("tanpa perubahan: %v", err)
	}

	// hapus akar → satu item di sampah (children = 3); turunan tidak bisa dipurge sendiri
	if _, err := s.DeleteNote(ctx, DeleteNoteRequestObject{Id: root.Id}); err != nil {
		t.Fatal(err)
	}
	items := s.testTrashIDs(t)
	if len(items) != 1 || items[root.Id].Children == nil || *items[root.Id].Children != 3 {
		t.Fatalf("sampah: %+v", items)
	}
	if err := s.inTx(ctx, func(q *store.Queries) error { return trash.Purge(ctx, q, "note", g.Id) }); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("purge turunan harus ErrNoRows, dapat %v", err)
	}
	if _, err := s.GetNote(ctx, GetNoteRequestObject{Id: g.Id}); statusOf(err) != 404 {
		t.Fatalf("GET catatan di sampah: %v", err)
	}

	// pulihkan akar → seluruh subpohon kembali
	if _, err := s.RestoreNote(ctx, RestoreNoteRequestObject{Id: root.Id}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetNote(ctx, GetNoteRequestObject{Id: g.Id}); err != nil {
		t.Fatalf("cucu tidak kembali: %v", err)
	}

	// hapus anak a (subpohon a+cucu), lalu akar; pulihkan a → jadi akar karena induknya di sampah
	if _, err := s.DeleteNote(ctx, DeleteNoteRequestObject{Id: a.Id}); err != nil {
		t.Fatal(err)
	}
	time.Sleep(5 * time.Millisecond)
	if _, err := s.DeleteNote(ctx, DeleteNoteRequestObject{Id: root.Id}); err != nil {
		t.Fatal(err)
	}
	rr, err := s.RestoreNote(ctx, RestoreNoteRequestObject{Id: a.Id})
	if err != nil || Note(rr.(RestoreNote200JSONResponse)).ParentId != nil {
		t.Fatalf("pulihkan dengan induk di sampah: %v %+v", err, rr)
	}

	// purge akar tetap berhasil walau ada catatan lain yang pernah menjadi anaknya; hasilnya subpohon hilang
	if err := s.inTx(ctx, func(q *store.Queries) error { return trash.Purge(ctx, q, "note", root.Id) }); err != nil {
		t.Fatal(err)
	}
	if left := s.testTrashIDs(t); len(left) != 0 {
		t.Fatalf("sampah harus kosong: %+v", left)
	}
	if _, err := s.GetNote(ctx, GetNoteRequestObject{Id: b.Id}); statusOf(err) != 404 {
		t.Fatalf("b seharusnya terhapus permanen: %v", err)
	}
}
