// Package prsync menyimpan hasil review PR dari GitHub ke database.
package prsync

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/adi-santoso/runut/internal/github"
	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	Pool *pgxpool.Pool
	Loc  *time.Location
	mu   sync.Mutex
}

// ErrBusy dikembalikan bila sync lain sedang berjalan.
var ErrBusy = errors.New("sync GitHub sedang berjalan")

func (s *Service) today() time.Time {
	n := time.Now().In(s.Loc)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

// DefaultSince: sehari sebelum sync terakhir yang berhasil (supaya review terlambat ikut), atau 14 hari lalu.
func (s *Service) DefaultSince(ctx context.Context) time.Time {
	last, err := store.New(s.Pool).LastSuccessfulSync(ctx)
	if err != nil {
		return s.today().AddDate(0, 0, -14)
	}
	l := last.StartedAt.In(s.Loc)
	return time.Date(l.Year(), l.Month(), l.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -1)
}

// Run menarik PR yang saya review sejak `since` (review terakhir ≥ since) dan, bila until diisi,
// mengabaikan PR yang review pertamanya setelah until.
func (s *Service) Run(ctx context.Context, trigger string, since, until *time.Time) (store.SyncRun, error) {
	if !s.mu.TryLock() {
		return store.SyncRun{}, ErrBusy
	}
	defer s.mu.Unlock()

	if since == nil {
		d := s.DefaultSince(ctx)
		since = &d
	}
	q := store.New(s.Pool)
	run, err := q.CreateSyncRun(ctx, store.CreateSyncRunParams{Trigger: trigger, Since: since, Until: until})
	if err != nil {
		return run, err
	}
	found, added, updated, runErr := s.run(ctx, *since, until)
	var msg *string
	if runErr != nil {
		m := runErr.Error()
		msg = &m
	}
	fin, err := q.FinishSyncRun(context.WithoutCancel(ctx), store.FinishSyncRunParams{
		ID: run.ID, Found: i32(found), Added: i32(added), Updated: i32(updated), Error: msg,
	})
	if err != nil {
		return run, err
	}
	return fin, runErr
}

func (s *Service) run(ctx context.Context, since time.Time, until *time.Time) (found, added, updated int, err error) {
	client, err := github.NewFromGH(ctx)
	if err != nil {
		return 0, 0, 0, err
	}
	login, err := s.Login(ctx, client)
	if err != nil {
		return 0, 0, 0, err
	}
	prs, err := client.ReviewedSince(ctx, login, since.AddDate(0, 0, -1))
	if err != nil {
		return 0, 0, 0, err
	}

	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return 0, 0, 0, err
	}
	defer tx.Rollback(ctx)
	q := store.New(tx)
	resolver, err := newProjectResolver(ctx, q)
	if err != nil {
		return 0, 0, 0, err
	}
	people := map[string]int64{}

	for _, pr := range prs {
		sum, ok := github.Summarize(pr.Reviews.Nodes, s.Loc)
		if !ok {
			continue
		}
		last := sum.LastReviewAt.In(s.Loc)
		if time.Date(last.Year(), last.Month(), last.Day(), 0, 0, 0, 0, time.UTC).Before(since) {
			continue
		}
		if until != nil && sum.ReviewDate.After(*until) {
			continue
		}
		found++

		projectID, err := resolver.resolve(ctx, pr.Repository.NameWithOwner, pr.Repository.Name)
		if err != nil {
			return found, added, updated, err
		}
		var author *string
		var personID *int64
		if pr.Author != nil && pr.Author.Login != "" {
			author = &pr.Author.Login
			key := strings.ToLower(pr.Author.Login)
			id, ok := people[key]
			if !ok {
				p, err := q.EnsurePersonByLogin(ctx, pr.Author.Login)
				if err != nil {
					return found, added, updated, err
				}
				id, people[key] = p.ID, p.ID
			}
			personID = &id
		}
		state := store.PrState(strings.ToLower(pr.State))
		result := store.ReviewResult(sum.Result)

		prev, prevErr := q.GetPullRequestByRepoNumber(ctx, store.GetPullRequestByRepoNumberParams{Repo: pr.Repository.NameWithOwner, Number: int32(pr.Number)})
		if prevErr != nil && !errors.Is(prevErr, pgx.ErrNoRows) {
			return found, added, updated, prevErr
		}
		switch {
		case errors.Is(prevErr, pgx.ErrNoRows):
			added++
		case prev.Result != result || prev.ReviewRound != int32(sum.Round) || prev.MyCommentCount != int32(sum.Comments) ||
			prev.State == nil || *prev.State != state || !prev.ReviewDate.Equal(sum.ReviewDate) || prev.CommitsCount == nil:
			updated++
		}

		first := sum.FirstReviewAt
		id, err := q.UpsertPullRequest(ctx, store.UpsertPullRequestParams{
			Repo: pr.Repository.NameWithOwner, Number: int32(pr.Number), Url: pr.URL, Title: pr.Title,
			AuthorLogin: author, AuthorPersonID: personID, ProjectID: projectID, State: &state,
			BaseRef: str(pr.BaseRefName), HeadRef: str(pr.HeadRefName),
			ChangedFiles: i32(pr.ChangedFiles), CommitsCount: i32(pr.Commits.TotalCount),
			Additions: i32(pr.Additions), Deletions: i32(pr.Deletions), FirstReviewAt: &first,
			ReviewDate: sum.ReviewDate, Result: result, ReviewRound: int32(sum.Round), MyCommentCount: int32(sum.Comments),
		})
		if err != nil {
			return found, added, updated, err
		}
		for _, r := range pr.Reviews.Nodes {
			if r.SubmittedAt.IsZero() {
				continue
			}
			if err := q.UpsertPrReview(ctx, store.UpsertPrReviewParams{
				PrID: id, GithubReviewID: r.ID, State: r.State, SubmittedAt: r.SubmittedAt, CommentCount: int32(r.Comments.TotalCount),
			}); err != nil {
				return found, added, updated, err
			}
		}
		for _, c := range pr.Commits.Nodes {
			var by *string
			if c.Commit.Author.User != nil {
				by = &c.Commit.Author.User.Login
			}
			at := c.Commit.CommittedDate
			if err := q.UpsertPrCommit(ctx, store.UpsertPrCommitParams{
				PrID: id, Sha: c.Commit.OID, MessageHeadline: str(c.Commit.MessageHeadline), AuthorLogin: by,
				CommittedAt: &at, Url: str(c.Commit.URL),
			}); err != nil {
				return found, added, updated, err
			}
		}
	}
	return found, added, updated, tx.Commit(ctx)
}

// Login: login GitHub dari setting github_login, atau akun `gh`.
func (s *Service) Login(ctx context.Context, c *github.Client) (string, error) {
	if raw, err := store.New(s.Pool).GetSetting(ctx, "github_login"); err == nil {
		var login string
		if json.Unmarshal(raw, &login) == nil && login != "" {
			return login, nil
		}
	}
	return c.Viewer(ctx)
}

// projectResolver memetakan repo ke project: pola persis atau awalan dengan "*", yang terpanjang menang.
// Repo tanpa pemetaan → project bernama repo (dibuat bila belum ada) + pemetaan baru.
type projectResolver struct {
	q        *store.Queries
	patterns []store.ProjectRepo
}

func newProjectResolver(ctx context.Context, q *store.Queries) (*projectResolver, error) {
	repos, err := q.ListProjectRepos(ctx)
	if err != nil {
		return nil, err
	}
	sort.Slice(repos, func(i, j int) bool { return len(repos[i].Pattern) > len(repos[j].Pattern) })
	return &projectResolver{q: q, patterns: repos}, nil
}

func (r *projectResolver) resolve(ctx context.Context, full, name string) (*int64, error) {
	for _, p := range r.patterns {
		if matchPattern(p.Pattern, full) {
			id := p.ProjectID
			return &id, nil
		}
	}
	proj, err := r.q.GetProjectByName(ctx, name)
	if errors.Is(err, pgx.ErrNoRows) {
		proj, err = r.q.CreateProject(ctx, store.CreateProjectParams{Name: name})
	}
	if err != nil {
		return nil, err
	}
	repo, err := r.q.AddProjectRepo(ctx, store.AddProjectRepoParams{ProjectID: proj.ID, Pattern: full})
	if err != nil {
		return nil, err
	}
	r.patterns = append([]store.ProjectRepo{repo}, r.patterns...)
	return &proj.ID, nil
}

func matchPattern(pattern, repo string) bool {
	pattern, repo = strings.ToLower(pattern), strings.ToLower(repo)
	if prefix, ok := strings.CutSuffix(pattern, "*"); ok {
		return strings.HasPrefix(repo, prefix)
	}
	return pattern == repo
}

func i32(n int) *int32 { v := int32(n); return &v }

func str(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// MatchProject mencari project untuk repo dari pola yang ada (tanpa membuat project baru).
func MatchProject(repos []store.ProjectRepo, full string) *int64 {
	best := -1
	var id *int64
	for _, p := range repos {
		if len(p.Pattern) > best && matchPattern(p.Pattern, full) {
			best, id = len(p.Pattern), &p.ProjectID
		}
	}
	return id
}
