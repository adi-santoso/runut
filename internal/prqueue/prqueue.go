// Package prqueue menyimpan antrean review PR (PR yang menunggu review saya, ada commit baru setelah
// review saya, atau menunggu author) sebagai snapshot dari GitHub.
package prqueue

import (
	"context"
	"encoding/json"
	"sync"
	"time"

	"github.com/adi-santoso/runut/internal/github"
	"github.com/adi-santoso/runut/internal/prsync"
	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5/pgxpool"
)

const statusKey = "pr_queue_status"

// Status refresh terakhir (disimpan di settings).
type Status struct {
	RefreshedAt *time.Time `json:"refreshed_at,omitempty"`
	Error       string     `json:"error,omitempty"`
}

type Service struct {
	Pool *pgxpool.Pool
	Sync *prsync.Service // untuk login GitHub & pemetaan repo → project
	mu   sync.Mutex
}

func (s *Service) Status(ctx context.Context) Status {
	var st Status
	if raw, err := store.New(s.Pool).GetSetting(ctx, statusKey); err == nil {
		_ = json.Unmarshal(raw, &st)
	}
	return st
}

// Refresh mengambil antrean dari GitHub dan menimpa tabel. Bila refresh lain sedang berjalan,
// tunggu sampai selesai lalu kembali tanpa mengambil ulang.
func (s *Service) Refresh(ctx context.Context) error {
	if !s.mu.TryLock() {
		s.mu.Lock()
		s.mu.Unlock()
		return nil
	}
	defer s.mu.Unlock()
	err := s.refresh(ctx)
	st := s.Status(ctx)
	if err != nil {
		st.Error = err.Error()
	} else {
		now := time.Now()
		st = Status{RefreshedAt: &now}
	}
	raw, _ := json.Marshal(st)
	if serr := store.New(s.Pool).SetSetting(context.WithoutCancel(ctx), store.SetSettingParams{Key: statusKey, Value: raw}); serr != nil && err == nil {
		err = serr
	}
	return err
}

func (s *Service) refresh(ctx context.Context) error {
	client, err := github.NewFromGH(ctx)
	if err != nil {
		return err
	}
	login, err := s.Sync.Login(ctx, client)
	if err != nil {
		return err
	}
	items, err := client.ReviewQueue(ctx, login)
	if err != nil {
		return err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	q := store.New(tx)
	repos, err := q.ListProjectRepos(ctx)
	if err != nil {
		return err
	}
	if err := q.ClearPrQueue(ctx); err != nil {
		return err
	}
	for _, it := range items {
		var lastState *string
		if it.MyLastState != "" {
			lastState = &it.MyLastState
		}
		if err := q.InsertPrQueue(ctx, store.InsertPrQueueParams{
			Repo: it.Repo, Number: int32(it.Number), Url: it.URL, Title: it.Title, AuthorLogin: nonEmpty(it.AuthorLogin),
			ProjectID: prsync.MatchProject(repos, it.Repo), Kind: it.Kind, Rereview: it.Rereview, Since: it.Since,
			Additions: int32(it.Additions), Deletions: int32(it.Deletions), ChangedFiles: int32(it.ChangedFiles),
			NewCommits: int32(it.NewCommits), MyLastState: lastState, MyLastReviewAt: it.MyLastReviewAt, PrUpdatedAt: it.UpdatedAt,
		}); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func nonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
