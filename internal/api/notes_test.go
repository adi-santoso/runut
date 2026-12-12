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

	"catatanku/internal/store"
	"catatanku/internal/trash"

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
	linkMD := "[halaman](catatanku://note/" + fmt.Sprint(n.Id) + ")"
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
	updated, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: n.Id, Body: &NotePatch{Version: n.Version, ContentMd: &updatedMD}})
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
	if _, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: 99, ContentMd: &md}}); statusOf(err) != 409 {
		t.Fatalf("mau 409, dapat %v", err)
	}
	ur, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: 1, ContentMd: &md}})
	if err != nil {
		t.Fatal(err)
	}
	un := Note(ur.(UpdateNote200JSONResponse))
	if un.Content != nil || un.Version != 2 || un.Snippet != "Judul tebal kata" {
		t.Fatalf("hasil patch markdown: %+v", un)
	}
	// content tanpa content_text → 400
	blocks := []map[string]interface{}{{"type": "paragraph"}}
	if _, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: 2, Content: &blocks, ContentMd: &md}}); statusOf(err) != 400 {
		t.Fatalf("mau 400, dapat %v", err)
	}
	// tanpa perubahan → versi tetap
	nr, err := s.UpdateNote(ctx, UpdateNoteRequestObject{Id: a.Id, Body: &NotePatch{Version: 2}})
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
