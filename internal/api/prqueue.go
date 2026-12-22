package api

import (
	"context"

	"github.com/adi-santoso/runut/internal/store"
)

func (s *Server) prQueue(ctx context.Context) (PrQueue, error) {
	rows, err := s.q().ListPrQueue(ctx)
	if err != nil {
		return PrQueue{}, err
	}
	st := s.Queue.Status(ctx)
	out := PrQueue{RefreshedAt: st.RefreshedAt, Items: mapSlice(rows, toPrQueueItem)}
	if st.Error != "" {
		out.Error = &st.Error
	}
	return out, nil
}

func toPrQueueItem(r store.ListPrQueueRow) PrQueueItem {
	it := PrQueueItem{
		Repo: r.Repo, Number: int(r.Number), Url: r.Url, Title: r.Title, AuthorLogin: r.AuthorLogin,
		ProjectId: r.ProjectID, ProjectName: r.ProjectName, PrId: r.PrID, Kind: PrQueueItemKind(r.Kind),
		Rereview: r.Rereview, Since: r.Since, Additions: int(r.Additions), Deletions: int(r.Deletions),
		ChangedFiles: int(r.ChangedFiles), NewCommits: int(r.NewCommits), MyLastReviewAt: r.MyLastReviewAt,
		PrUpdatedAt: r.PrUpdatedAt,
	}
	if r.MyLastState != nil {
		st := PrQueueItemMyLastState(*r.MyLastState)
		it.MyLastState = &st
	}
	return it
}

func (s *Server) GetPrQueue(ctx context.Context, _ GetPrQueueRequestObject) (GetPrQueueResponseObject, error) {
	out, err := s.prQueue(ctx)
	return GetPrQueue200JSONResponse(out), err
}

func (s *Server) RefreshPrQueue(ctx context.Context, _ RefreshPrQueueRequestObject) (RefreshPrQueueResponseObject, error) {
	_ = s.Queue.Refresh(ctx) // error GitHub tercatat di status dan dikembalikan di field error
	out, err := s.prQueue(ctx)
	return RefreshPrQueue200JSONResponse(out), err
}
