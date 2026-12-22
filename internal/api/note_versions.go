package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/adi-santoso/runut/internal/notes"
	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5"
)

func snapshotBeforeEdit(ctx context.Context, q *store.Queries, id int64, changed bool, source store.EntrySource, overwrite bool) error {
	if !changed && !overwrite {
		return nil
	}
	apiWrite := source == store.EntrySourceApi || source == store.EntrySourceClaude
	var previous time.Time
	if !apiWrite && !overwrite {
		var err error
		previous, err = q.LatestNoteVersionDate(ctx, id)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
	}
	reason := notes.SnapshotReason(time.Now(), previous, changed, apiWrite, overwrite)
	if reason == "" {
		return nil
	}
	_, err := q.SnapshotNoteVersion(ctx, store.SnapshotNoteVersionParams{NoteID: id, Source: source, Reason: reason})
	return err
}

func (s *Server) ListNoteVersions(ctx context.Context, request ListNoteVersionsRequestObject) (ListNoteVersionsResponseObject, error) {
	q := s.q()
	if _, err := q.GetNote(ctx, request.Id); err != nil {
		return nil, err
	}
	rows, err := q.ListNoteVersions(ctx, request.Id)
	if err != nil {
		return nil, err
	}
	return ListNoteVersions200JSONResponse(mapSlice(rows, func(row store.ListNoteVersionsRow) NoteVersionSummary {
		return NoteVersionSummary{Id: row.ID, Version: int(row.Version), Title: row.Title,
			CreatedAt: row.CreatedAt, Source: NoteVersionSummarySource(row.Source),
			Reason: NoteVersionSummaryReason(row.Reason), SizeBytes: row.SizeBytes}
	})), nil
}

func (s *Server) GetNoteVersion(ctx context.Context, request GetNoteVersionRequestObject) (GetNoteVersionResponseObject, error) {
	row, err := s.q().GetNoteVersion(ctx, store.GetNoteVersionParams{NoteID: request.Id, ID: request.VersionId})
	if err != nil {
		return nil, err
	}
	var content *[]map[string]interface{}
	if len(row.Content) > 0 {
		if err := json.Unmarshal(row.Content, &content); err != nil {
			return nil, err
		}
	}
	var cover *NoteCover
	if len(row.Cover) != 0 {
		if err := json.Unmarshal(row.Cover, &cover); err != nil {
			return nil, err
		}
	}
	return GetNoteVersion200JSONResponse{
		Id: row.ID, Version: int(row.Version), Title: row.Title, Icon: row.Icon, Cover: cover, Content: content,
		ContentMd: row.ContentMd, MdAppendix: row.MdAppendix, CreatedAt: row.CreatedAt, Source: NoteVersionSource(row.Source),
		Reason: NoteVersionReason(row.Reason), SizeBytes: row.SizeBytes,
	}, nil
}

func (s *Server) RestoreNoteVersion(ctx context.Context, request RestoreNoteVersionRequestObject) (RestoreNoteVersionResponseObject, error) {
	if request.Body == nil || request.Body.Version < 1 {
		return nil, badRequest("version wajib diisi (versi catatan yang sedang dibuka)")
	}
	var response RestoreNoteVersion200JSONResponse
	err := s.inTx(ctx, func(q *store.Queries) error {
		current, err := q.GetNoteForUpdate(ctx, request.Id)
		if err != nil {
			return err
		}
		if int(current.Version) != request.Body.Version {
			return &httpError{status: http.StatusConflict, title: "Catatan sudah berubah",
				detail: fmt.Sprintf("versi sekarang %d, versi yang dikirim %d", current.Version, request.Body.Version)}
		}
		version, err := q.GetNoteVersion(ctx, store.GetNoteVersionParams{NoteID: request.Id, ID: request.VersionId})
		if err != nil {
			return err
		}
		undoID, err := q.SnapshotNoteVersion(ctx, store.SnapshotNoteVersionParams{
			NoteID: current.ID, Source: store.EntrySourceWeb, Reason: notes.VersionBeforeRestore,
		})
		if err != nil {
			return err
		}
		source := store.EntrySourceWeb
		_, err = q.UpdateNote(ctx, store.UpdateNoteParams{ID: current.ID, Version: current.Version,
			Title: &version.Title, SetIcon: true, Icon: version.Icon, SetContent: true, Content: version.Content,
			SetCover: true, Cover: version.Cover,
			ContentMd: &version.ContentMd, ContentText: &version.ContentText, SetAppendix: true, MdAppendix: &version.MdAppendix,
			Source: &source,
		})
		if err != nil {
			return err
		}
		if err := syncNoteRefs(ctx, q, current.ID, version.ContentMd); err != nil {
			return err
		}
		response.Body, err = s.loadNote(ctx, q, current.ID)
		response.Headers.XUndoVersionId = undoID
		return err
	})
	if err != nil {
		return nil, err
	}
	return response, nil
}
