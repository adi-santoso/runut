package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/adi-santoso/runut/internal/notes"
	"github.com/adi-santoso/runut/internal/store"
	"github.com/adi-santoso/runut/internal/uploads"

	"github.com/jackc/pgx/v5"
)

// snippetLen: panjang maksimum potongan isi di NoteSummary.
const snippetLen = 140

// NullableInt64 membedakan field yang tidak dikirim (Set=false) dari `null` (Set=true, Value=nil) di body PATCH.
type NullableInt64 struct {
	Set   bool
	Value *int64
}

// NullableNoteCover membedakan cover yang tidak dikirim dari null (hapus sampul).
type NullableNoteCover struct {
	Set   bool
	Value *NoteCover
}

func (n *NullableNoteCover) UnmarshalJSON(b []byte) error {
	n.Set = true
	if string(b) == "null" {
		n.Value = nil
		return nil
	}
	var value NoteCover
	if err := json.Unmarshal(b, &value); err != nil {
		return err
	}
	n.Value = &value
	return nil
}

func (n NullableNoteCover) MarshalJSON() ([]byte, error) {
	if n.Value == nil {
		return []byte("null"), nil
	}
	return json.Marshal(n.Value)
}

func validateNoteCover(c NoteCover) error {
	switch c.Type {
	case NoteCoverTypeGradient:
		if c.Value == nil || !c.Value.Valid() || c.Id != nil || c.Y != nil {
			return badRequest("cover gradien wajib memakai preset yang dikenal")
		}
	case NoteCoverTypeUpload:
		if c.Id == nil || c.Y == nil || *c.Y < 0 || *c.Y > 100 || c.Value != nil {
			return badRequest("cover gambar wajib berisi id upload dan posisi y 0–100")
		}
		if _, err := (uploads.Store{}).Path(*c.Id); err != nil {
			return badRequest("id upload cover tidak valid")
		}
	default:
		return badRequest("jenis cover tidak dikenal")
	}
	return nil
}

func (n *NullableInt64) UnmarshalJSON(b []byte) error {
	n.Set = true
	if string(b) == "null" {
		n.Value = nil
		return nil
	}
	var v int64
	if err := json.Unmarshal(b, &v); err != nil {
		return err
	}
	n.Value = &v
	return nil
}

func (n NullableInt64) MarshalJSON() ([]byte, error) {
	if n.Value == nil {
		return []byte("null"), nil
	}
	return json.Marshal(*n.Value)
}

// ---------- baca ----------

func (s *Server) noteTree(ctx context.Context, q *store.Queries, projectID *int64) (NoteList, error) {
	rows, err := q.ListNotes(ctx, projectID)
	if err != nil {
		return NoteList{}, err
	}
	return NoteList{Items: mapSlice(rows, toNoteSummary)}, nil
}

func (s *Server) loadNote(ctx context.Context, q *store.Queries, id int64) (Note, error) {
	row, err := q.GetNote(ctx, id)
	if err != nil {
		return Note{}, err
	}
	anc, err := q.NoteAncestors(ctx, id)
	if err != nil {
		return Note{}, err
	}
	out, err := toNote(row, anc)
	if err != nil {
		return Note{}, err
	}
	backs, err := q.ListNoteBacklinks(ctx, store.ListNoteBacklinksParams{Kind: "note", RefID: id})
	if err != nil {
		return Note{}, err
	}
	out.Backlinks = mapSlice(backs, toBacklinkSummary)
	return out, nil
}

func syncNoteRefs(ctx context.Context, q *store.Queries, noteID int64, md string) error {
	if err := q.ReplaceNoteRefs(ctx, noteID); err != nil {
		return err
	}
	for _, ref := range notes.ParseRefs(md) {
		if err := q.InsertNoteRef(ctx, store.InsertNoteRefParams{NoteID: noteID, Kind: ref.Kind, RefID: ref.ID}); err != nil {
			return err
		}
	}
	return nil
}

func noteValuePtr[T any](v T) *T { return &v }

func toBacklinkSummary(r store.ListNoteBacklinksRow) NoteSummary {
	return NoteSummary{Id: r.ID, ParentId: r.ParentID, Position: r.Position, Title: r.Title, Icon: r.Icon,
		ProjectId: r.ProjectID, UpdatedAt: r.UpdatedAt, HasChildren: r.HasChildren, Snippet: notes.Snippet(r.SnippetSrc, snippetLen), IsTemplate: r.IsTemplate, IsBuiltin: r.IsBuiltin, PinnedAt: r.PinnedAt, PinnedPosition: r.PinnedPosition, OpenedAt: r.OpenedAt}
}

func (s *Server) ListNoteMentionSuggestions(ctx context.Context, r ListNoteMentionSuggestionsRequestObject) (ListNoteMentionSuggestionsResponseObject, error) {
	limit := 30
	if r.Params.Limit != nil {
		limit = *r.Params.Limit
	}
	if limit < 1 || limit > 30 {
		return nil, badRequest("limit harus antara 1 dan 30")
	}
	query := ""
	if r.Params.Q != nil {
		query = *r.Params.Q
	}
	query = strings.TrimSpace(query)
	pattern := "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(query) + "%"
	q := s.q()
	rows, err := q.ListMentionSuggestions(ctx, store.ListMentionSuggestionsParams{Lim: int32(limit), Q: query, Pattern: pattern})
	if err != nil {
		return nil, err
	}
	return ListNoteMentionSuggestions200JSONResponse(mapSlice(rows, func(r store.ListMentionSuggestionsRow) MentionSuggestion {
		return MentionSuggestion{Kind: MentionKind(r.Kind), Id: r.ID, Label: r.Label, Sublabel: r.Sublabel, Icon: r.Icon}
	})), nil
}

func (s *Server) ListNoteBacklinks(ctx context.Context, r ListNoteBacklinksRequestObject) (ListNoteBacklinksResponseObject, error) {
	if r.Params.Id < 1 {
		return nil, badRequest("id harus positif")
	}
	switch r.Params.Kind {
	case MentionKindProject, MentionKindPerson, MentionKindPullRequest, MentionKindActivity, MentionKindDecision, MentionKindNote:
	default:
		return nil, badRequest("kind tidak dikenal")
	}
	rows, err := s.q().ListNoteBacklinks(ctx, store.ListNoteBacklinksParams{Kind: string(r.Params.Kind), RefID: r.Params.Id})
	if err != nil {
		return nil, err
	}
	return ListNoteBacklinks200JSONResponse(mapSlice(rows, toBacklinkSummary)), nil
}

func (s *Server) ListNotes(ctx context.Context, r ListNotesRequestObject) (ListNotesResponseObject, error) {
	if r.Params.ProjectId != nil && *r.Params.ProjectId < 1 {
		return nil, badRequest("project_id harus positif")
	}
	out, err := s.noteTree(ctx, s.q(), r.Params.ProjectId)
	if err != nil {
		return nil, err
	}
	return ListNotes200JSONResponse(out), nil
}

func (s *Server) ListNoteTemplates(ctx context.Context, _ ListNoteTemplatesRequestObject) (ListNoteTemplatesResponseObject, error) {
	rows, err := s.q().ListNoteTemplates(ctx)
	if err != nil {
		return nil, err
	}
	return ListNoteTemplates200JSONResponse(mapSlice(rows, func(r store.ListNoteTemplatesRow) NoteSummary {
		return NoteSummary{Id: r.ID, ParentId: r.ParentID, Position: r.Position, Title: r.Title, Icon: r.Icon, ProjectId: r.ProjectID, UpdatedAt: r.UpdatedAt,
			HasChildren: r.HasChildren, Snippet: notes.Snippet(r.SnippetSrc, snippetLen), IsTemplate: r.IsTemplate, IsBuiltin: r.IsBuiltin, PinnedAt: r.PinnedAt, PinnedPosition: r.PinnedPosition, OpenedAt: r.OpenedAt}
	})), nil
}

func (s *Server) ListRecentlyOpenedNotes(ctx context.Context, _ ListRecentlyOpenedNotesRequestObject) (ListRecentlyOpenedNotesResponseObject, error) {
	rows, err := s.q().ListRecentOpenedNotes(ctx, 5)
	if err != nil {
		return nil, err
	}
	return ListRecentlyOpenedNotes200JSONResponse(mapSlice(rows, func(r store.ListRecentOpenedNotesRow) NoteSummary {
		return NoteSummary{Id: r.ID, ParentId: r.ParentID, Position: r.Position, Title: r.Title, Icon: r.Icon, ProjectId: r.ProjectID, UpdatedAt: r.UpdatedAt,
			HasChildren: r.HasChildren, Snippet: notes.Snippet(r.SnippetSrc, snippetLen), IsTemplate: r.IsTemplate, IsBuiltin: r.IsBuiltin, PinnedAt: r.PinnedAt, PinnedPosition: r.PinnedPosition, OpenedAt: r.OpenedAt}
	})), nil
}

func (s *Server) GetNote(ctx context.Context, r GetNoteRequestObject) (GetNoteResponseObject, error) {
	n, err := s.loadNote(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return GetNote200JSONResponse(n), nil
}

func (s *Server) MakeNoteTemplate(ctx context.Context, r MakeNoteTemplateRequestObject) (MakeNoteTemplateResponseObject, error) {
	var out Note
	err := s.inTx(ctx, func(q *store.Queries) error {
		if _, err := q.GetNote(ctx, r.Id); err != nil {
			return err
		}
		source := store.EntrySourceWeb
		if r.Body != nil && r.Body.Source != nil {
			source = store.EntrySource(*r.Body.Source)
		}
		id, err := q.CreateNoteTemplateCopy(ctx, store.CreateNoteTemplateCopyParams{ID: r.Id, Source: source})
		if err != nil {
			return err
		}
		copy, err := q.GetNote(ctx, id)
		if err != nil {
			return err
		}
		if err := syncNoteRefs(ctx, q, id, copy.ContentMd); err != nil {
			return err
		}
		out, err = s.loadNote(ctx, q, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return MakeNoteTemplate200JSONResponse(out), nil
}

func (s *Server) OrderNotePin(ctx context.Context, r OrderNotePinRequestObject) (OrderNotePinResponseObject, error) {
	b := r.Body
	var out NoteList
	err := s.inTx(ctx, func(q *store.Queries) error {
		if err := q.LockNotePinOrder(ctx); err != nil {
			return err
		}
		rows, err := q.ListPinnedNotes(ctx)
		if err != nil {
			return err
		}
		ids := make([]int64, 0, len(rows))
		found := false
		for _, row := range rows {
			if row.ID == r.Id {
				found = true
				continue
			}
			ids = append(ids, row.ID)
		}
		if !found {
			return pgx.ErrNoRows
		}
		idx := len(ids)
		if b != nil && b.BeforeId != nil {
			idx = -1
			for i, id := range ids {
				if id == *b.BeforeId {
					idx = i
					break
				}
			}
			if idx < 0 {
				return badRequest("before_id bukan catatan favorit aktif")
			}
		}
		ids = append(ids, 0)
		copy(ids[idx+1:], ids[idx:])
		ids[idx] = r.Id
		for i, id := range ids {
			pos := float64(i + 1)
			if _, err := q.SetNotePinnedPosition(ctx, store.SetNotePinnedPositionParams{ID: id, PinnedPosition: &pos}); err != nil {
				return err
			}
		}
		out, err = s.noteTree(ctx, q, nil)
		return err
	})
	if err != nil {
		return nil, err
	}
	return OrderNotePin200JSONResponse(out), nil
}

func (s *Server) MarkNoteOpened(ctx context.Context, r MarkNoteOpenedRequestObject) (MarkNoteOpenedResponseObject, error) {
	n, err := s.q().MarkNoteOpened(ctx, r.Id)
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, pgx.ErrNoRows
	}
	row, err := s.q().GetNote(ctx, r.Id)
	if err != nil {
		return nil, err
	}
	return MarkNoteOpened200JSONResponse(toNoteSummaryFromGet(row)), nil
}

func toNoteSummaryFromGet(r store.GetNoteRow) NoteSummary {
	return NoteSummary{Id: r.ID, ParentId: r.ParentID, Position: r.Position, Title: r.Title, Icon: r.Icon, ProjectId: r.ProjectID, UpdatedAt: r.UpdatedAt,
		HasChildren: r.HasChildren, Snippet: notes.Snippet(r.ContentText, snippetLen), IsTemplate: r.IsTemplate, IsBuiltin: r.BuiltinKey != nil, PinnedAt: r.PinnedAt, PinnedPosition: r.PinnedPosition, OpenedAt: r.OpenedAt}
}

// ---------- posisi ----------

// insertPosition menghitung posisi untuk catatan (exclude = catatan yang dipindah, 0 bila baru) di bawah `parent`.
// Tanpa anchor: paling akhir. Dengan anchor: tepat sebelum/sesudah saudara itu. Bila jarak tetangga terlalu kecil,
// saudara dinomori ulang (1, 2, 3, …) di transaksi yang sama.
func insertPosition(ctx context.Context, q *store.Queries, parent *int64, exclude int64, anchor *int64, before bool) (float64, error) {
	sibs, err := q.ListNoteSiblings(ctx, store.ListNoteSiblingsParams{ParentID: parent, ExcludeID: exclude})
	if err != nil {
		return 0, err
	}
	idx := len(sibs)
	if anchor != nil {
		idx = -1
		for i, sb := range sibs {
			if sb.ID == *anchor {
				idx = i
				if !before {
					idx++
				}
				break
			}
		}
		if idx < 0 {
			return 0, badRequest("catatan acuan (before_id/after_id) bukan saudara di induk tujuan")
		}
	}
	positions := make([]float64, len(sibs))
	for i, sb := range sibs {
		positions[i] = sb.Position
	}
	pos, renumber := notes.PositionAt(positions, idx)
	if renumber {
		positions = notes.Renumbered(len(sibs))
		for i, sb := range sibs {
			if err := q.SetNotePosition(ctx, store.SetNotePositionParams{ID: sb.ID, Position: positions[i]}); err != nil {
				return 0, err
			}
		}
		pos, _ = notes.PositionAt(positions, idx)
	}
	return pos, nil
}

func (s *Server) requireParent(ctx context.Context, q *store.Queries, parent *int64) error {
	if parent == nil {
		return nil
	}
	p, err := q.GetNote(ctx, *parent)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return badRequest("catatan induk tidak ditemukan")
		}
		return err
	}
	if p.IsTemplate {
		return badRequest("template tidak bisa menjadi induk catatan")
	}
	return nil
}

// ---------- tulis ----------

func (s *Server) CreateNote(ctx context.Context, r CreateNoteRequestObject) (CreateNoteResponseObject, error) {
	b := r.Body
	source := store.EntrySourceApi
	if b.Source != nil {
		source = store.EntrySource(*b.Source)
	}
	md := deref(b.ContentMd)
	icon := emptyToNil(b.Icon)
	var projectID *int64
	var out Note
	err := s.inTx(ctx, func(q *store.Queries) error {
		if err := s.requireParent(ctx, q, b.ParentId); err != nil {
			return err
		}
		if b.ParentId != nil {
			parent, err := q.GetNote(ctx, *b.ParentId)
			if err != nil {
				return err
			}
			projectID = parent.ProjectID
		}
		pos, err := insertPosition(ctx, q, b.ParentId, 0, b.AfterId, false)
		if err != nil {
			return err
		}
		title := strings.TrimSpace(deref(b.Title))
		var id int64
		if b.TemplateId != nil {
			tpl, err := q.GetNoteTemplate(ctx, *b.TemplateId)
			if err != nil {
				return err
			}
			parentTitle := ""
			if b.ParentId != nil {
				p, err := q.GetNote(ctx, *b.ParentId)
				if err != nil {
					return err
				}
				parentTitle = p.Title
			}
			sprintName := ""
			if s.Sprints != nil {
				current, err := s.Sprints.Current(ctx)
				if err != nil {
					return err
				}
				sprintName = current.Name
			}
			replace := func(v string) string { return notes.TemplateVariables(v, s.today(), sprintName, parentTitle) }
			md = replace(tpl.ContentMd)
			if title == "" {
				title = replace(tpl.Title)
			}
			if icon == nil {
				icon = tpl.Icon
			}
			if projectID == nil {
				projectID = tpl.ProjectID
			}
			var content []byte
			if tpl.Content != nil {
				var blocks []map[string]interface{}
				if err := json.Unmarshal(tpl.Content, &blocks); err != nil {
					return err
				}
				for _, block := range blocks {
					replaceJSONStrings(block, replace)
				}
				content, err = json.Marshal(blocks)
				if err != nil {
					return err
				}
			}
			appendix := replace(tpl.MdAppendix)
			id, err = q.InsertNoteFromTemplate(ctx, store.InsertNoteFromTemplateParams{
				ParentID: b.ParentId, Position: pos, Title: title, Icon: icon, Content: content, ContentMd: md,
				ContentText: notes.MarkdownToText(md), Source: source, ProjectID: projectID, Cover: tpl.Cover, MdAppendix: appendix,
			})
		} else {
			id, err = q.InsertNote(ctx, store.InsertNoteParams{
				ParentID: b.ParentId, Position: pos, Title: title, Icon: icon,
				ContentMd: md, ContentText: notes.MarkdownToText(md), Source: source, ProjectID: projectID,
			})
		}
		if err != nil {
			return err
		}
		if err := syncNoteRefs(ctx, q, id, md); err != nil {
			return err
		}
		out, err = s.loadNote(ctx, q, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return CreateNote201JSONResponse(out), nil
}

func replaceJSONStrings(value interface{}, replace func(string) string) {
	switch v := value.(type) {
	case map[string]interface{}:
		for k, child := range v {
			if text, ok := child.(string); ok {
				v[k] = replace(text)
			} else {
				replaceJSONStrings(child, replace)
			}
		}
	case []interface{}:
		for i, child := range v {
			if text, ok := child.(string); ok {
				v[i] = replace(text)
			} else {
				replaceJSONStrings(child, replace)
			}
		}
	}
}

func appendMarkdown(base, extra string) string {
	base, extra = strings.TrimRight(base, "\n"), strings.TrimLeft(extra, "\n")
	if base == "" {
		return extra
	}
	if extra == "" {
		return base
	}
	return base + "\n\n" + extra
}

func (s *Server) AppendNote(ctx context.Context, r AppendNoteRequestObject) (AppendNoteResponseObject, error) {
	b := r.Body
	if b == nil || strings.TrimSpace(b.ContentMd) == "" {
		return nil, badRequest("content_md wajib diisi")
	}
	source := store.EntrySourceApi
	if b.Source != nil {
		source = store.EntrySource(*b.Source)
	}
	var out Note
	err := s.inTx(ctx, func(q *store.Queries) error {
		current, err := q.GetNoteForUpdate(ctx, r.Id)
		if err != nil {
			return err
		}
		if err := snapshotBeforeEdit(ctx, q, r.Id, true, source, false); err != nil {
			return err
		}
		contentMd := appendMarkdown(current.ContentMd, b.ContentMd)
		appendix := appendMarkdown(current.MdAppendix, b.ContentMd)
		rows, err := q.UpdateNote(ctx, store.UpdateNoteParams{
			ID: r.Id, Version: current.Version, ContentMd: &contentMd,
			ContentText: noteValuePtr(notes.MarkdownToText(contentMd)), SetAppendix: true, MdAppendix: &appendix, Source: &source,
		})
		if err != nil {
			return err
		}
		if rows == 0 {
			return &httpError{status: http.StatusConflict, title: "Catatan sudah berubah", detail: "silakan muat versi terbaru"}
		}
		if err := syncNoteRefs(ctx, q, r.Id, contentMd); err != nil {
			return err
		}
		out, err = s.loadNote(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return AppendNote200JSONResponse(out), nil
}

func (s *Server) UpdateNote(ctx context.Context, r UpdateNoteRequestObject) (UpdateNoteResponseObject, error) {
	b := r.Body
	contentChanges := b.Title != nil || b.Content != nil || b.ContentMd != nil || b.Icon != nil || b.ProjectId.Set || b.Cover.Set
	if contentChanges && (b.Version == nil || *b.Version < 1) {
		return nil, badRequest("version wajib diisi (versi catatan yang sedang diubah)")
	}
	if b.Content != nil && (b.ContentMd == nil || b.ContentText == nil) {
		return nil, badRequest("content wajib disertai content_md dan content_text")
	}
	if b.ContentText != nil && b.Content == nil {
		return nil, badRequest("content_text hanya dipakai bersama content; untuk tulisan Markdown cukup kirim content_md")
	}
	p := store.UpdateNoteParams{ID: r.Id, Version: int32(deref(b.Version)), Title: trimPtr(b.Title)}
	mergeAppendix := b.MergeAppendix != nil && *b.MergeAppendix
	if mergeAppendix && b.Content == nil {
		return nil, badRequest("merge_appendix hanya berlaku bersama content blok")
	}
	switch {
	case b.Content != nil:
		raw, err := json.Marshal(*b.Content)
		if err != nil {
			return nil, badRequest("content tidak valid: " + err.Error())
		}
		p.SetContent, p.Content, p.ContentText = true, raw, b.ContentText
	case b.ContentMd != nil: // tulisan Markdown (API/Claude): blok dikosongkan, teks polos dibuat server
		text := notes.MarkdownToText(*b.ContentMd)
		p.SetContent, p.Content, p.ContentText = true, nil, &text
	}
	if b.Icon != nil {
		p.SetIcon, p.Icon = true, emptyToNil(b.Icon)
	}
	if b.ProjectId.Set {
		p.SetProject, p.ProjectID = true, b.ProjectId.Value
	}
	if b.Source != nil {
		src := store.EntrySource(*b.Source)
		p.Source = &src
	}
	if b.Cover.Set && b.Cover.Value != nil {
		if err := validateNoteCover(*b.Cover.Value); err != nil {
			return nil, err
		}
		cover, err := json.Marshal(b.Cover.Value)
		if err != nil {
			return nil, badRequest("cover tidak valid: " + err.Error())
		}
		p.SetCover, p.Cover = true, cover
	} else if b.Cover.Set {
		p.SetCover = true
	}
	changes := p.Title != nil || p.SetIcon || p.SetContent || p.SetProject || p.SetAppendix || p.SetCover

	var out Note
	err := s.inTx(ctx, func(q *store.Queries) error {
		if b.Pinned != nil {
			if err := q.LockNotePinOrder(ctx); err != nil {
				return err
			}
			n, err := q.SetNotePinned(ctx, store.SetNotePinnedParams{ID: r.Id, Pinned: *b.Pinned})
			if err != nil {
				return err
			}
			if n == 0 {
				return pgx.ErrNoRows
			}
		}
		if changes {
			cur, err := q.GetNoteForUpdate(ctx, r.Id)
			if err != nil {
				return err
			}
			if int(cur.Version) != *b.Version {
				return &httpError{status: http.StatusConflict, title: "Catatan sudah berubah",
					detail: fmt.Sprintf("versi sekarang %d, versi yang dikirim %d", cur.Version, *b.Version)}
			}
			if b.ContentMd != nil {
				md := *b.ContentMd
				if cur.MdAppendix != "" && !mergeAppendix {
					md = appendMarkdown(md, cur.MdAppendix)
					text := notes.MarkdownToText(md)
					p.ContentText = &text
				}
				p.ContentMd = &md
			}
			if mergeAppendix {
				p.SetAppendix = true
				p.MdAppendix = noteValuePtr("")
			}
			if b.Cover.Set && b.Cover.Value != nil && b.Cover.Value.Type == NoteCoverTypeUpload {
				if _, err := q.GetUpload(ctx, *b.Cover.Value.Id); err != nil {
					if errors.Is(err, pgx.ErrNoRows) {
						return badRequest("berkas cover tidak ditemukan")
					}
					return err
				}
			}
			source := store.EntrySourceApi
			if p.Source != nil {
				source = *p.Source
			}
			changed := p.SetContent || p.SetCover || p.Title != nil && *p.Title != cur.Title
			if err := snapshotBeforeEdit(ctx, q, r.Id, changed, source, b.Overwrite != nil && *b.Overwrite); err != nil {
				return err
			}
			n, err := q.UpdateNote(ctx, p)
			if err != nil {
				return err
			}
			if n == 0 {
				return &httpError{status: http.StatusConflict, title: "Catatan sudah berubah",
					detail: fmt.Sprintf("versi sekarang %d, versi yang dikirim %d", cur.Version, *b.Version)}
			}
			if p.ContentMd != nil {
				if err := syncNoteRefs(ctx, q, r.Id, *p.ContentMd); err != nil {
					return err
				}
			}
		}
		var err error
		out, err = s.loadNote(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return UpdateNote200JSONResponse(out), nil
}

func (s *Server) MoveNote(ctx context.Context, r MoveNoteRequestObject) (MoveNoteResponseObject, error) {
	b := r.Body
	if b.BeforeId != nil && b.AfterId != nil {
		return nil, badRequest("isi salah satu: before_id atau after_id")
	}
	anchor, before := b.AfterId, false
	if b.BeforeId != nil {
		anchor, before = b.BeforeId, true
	}
	if anchor != nil && *anchor == r.Id {
		return nil, badRequest("catatan acuan tidak boleh catatan yang dipindah")
	}
	var out NoteList
	err := s.inTx(ctx, func(q *store.Queries) error {
		if _, err := q.GetNote(ctx, r.Id); err != nil {
			return err
		}
		if err := s.requireParent(ctx, q, b.ParentId); err != nil {
			return err
		}
		if b.ParentId != nil {
			rows, err := q.ListNoteParents(ctx)
			if err != nil {
				return err
			}
			parentOf := make(map[int64]int64, len(rows))
			for _, x := range rows {
				parentOf[x.ID] = *x.ParentID
			}
			if notes.CreatesCycle(parentOf, r.Id, *b.ParentId) {
				return badRequest("catatan tidak bisa dipindah ke dalam turunannya sendiri")
			}
		}
		pos, err := insertPosition(ctx, q, b.ParentId, r.Id, anchor, before)
		if err != nil {
			return err
		}
		if n, err := q.MoveNote(ctx, store.MoveNoteParams{ID: r.Id, ParentID: b.ParentId, Position: pos}); err != nil || n == 0 {
			if err == nil {
				err = pgx.ErrNoRows
			}
			return err
		}
		out, err = s.noteTree(ctx, q, nil)
		return err
	})
	if err != nil {
		return nil, err
	}
	return MoveNote200JSONResponse(out), nil
}

func (s *Server) DeleteNote(ctx context.Context, r DeleteNoteRequestObject) (DeleteNoteResponseObject, error) {
	n, err := s.q().SoftDeleteNoteTree(ctx, r.Id)
	if err == nil && n == 0 {
		err = pgx.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	return DeleteNote204Response{}, nil
}

func (s *Server) RestoreNote(ctx context.Context, r RestoreNoteRequestObject) (RestoreNoteResponseObject, error) {
	var out Note
	err := s.inTx(ctx, func(q *store.Queries) error {
		if err := q.DetachNoteFromTrashedParent(ctx, r.Id); err != nil {
			return err
		}
		n, err := q.RestoreNoteTree(ctx, r.Id)
		if err != nil {
			return err
		}
		if n == 0 {
			return pgx.ErrNoRows
		}
		out, err = s.loadNote(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return RestoreNote200JSONResponse(out), nil
}
