package api

import (
	"context"

	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/backup"
	"github.com/adi-santoso/runut/internal/config"
	"github.com/adi-santoso/runut/internal/prqueue"
	"github.com/adi-santoso/runut/internal/prsync"
	"github.com/adi-santoso/runut/internal/sprint"
	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5/pgxpool"
	openapi_types "github.com/oapi-codegen/runtime/types"
)

// Server mengimplementasikan StrictServerInterface (kontrak dari api/openapi.yaml).
type Server struct {
	Pool      *pgxpool.Pool
	Sprints   *sprint.Service
	Backups   *backup.Service
	UploadDir string
	Sync      *prsync.Service
	Queue     *prqueue.Service
	Loc       *time.Location
	AppURL    string // mis. http://127.0.0.1:7777, untuk tautan di notifikasi
}

var _ StrictServerInterface = (*Server)(nil)

func (s *Server) q() *store.Queries { return store.New(s.Pool) }

func (s *Server) today() time.Time {
	n := time.Now().In(s.Loc)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, time.UTC)
}

// ---------- sistem ----------

func (s *Server) GetHealth(ctx context.Context, _ GetHealthRequestObject) (GetHealthResponseObject, error) {
	db := "ok"
	if err := s.Pool.Ping(ctx); err != nil {
		db = err.Error()
	}
	return GetHealth200JSONResponse{Status: "ok", Version: config.Version, Database: db}, nil
}

func (s *Server) GetMeta(ctx context.Context, _ GetMetaRequestObject) (GetMetaResponseObject, error) {
	q := s.q()
	cats, err := q.ListCategories(ctx, false)
	if err != nil {
		return nil, err
	}
	projects, err := s.projects(ctx, false)
	if err != nil {
		return nil, err
	}
	people, err := q.ListPeople(ctx, false)
	if err != nil {
		return nil, err
	}
	counts, err := q.CountRecords(ctx)
	if err != nil {
		return nil, err
	}
	out := GetMeta200JSONResponse{
		Today:      date(s.today()),
		Categories: mapSlice(cats, toCategory),
		Projects:   projects,
		People:     mapSlice(people, toPerson),
	}
	out.Counts.Activities = int(counts.Activities)
	out.Counts.PullRequests = int(counts.PullRequests)
	out.Counts.Decisions = int(counts.Decisions)
	out.Counts.FirstDate = date(counts.FirstDate)
	out.Counts.LastDate = date(counts.LastDate)
	if cur, err := s.Sprints.Current(ctx); err == nil {
		sp := toSprint(cur)
		out.CurrentSprint = &sp
	}
	return out, nil
}

func (s *Server) ListBackups(_ context.Context, _ ListBackupsRequestObject) (ListBackupsResponseObject, error) {
	files, err := s.Backups.List()
	if err != nil {
		return nil, err
	}
	return ListBackups200JSONResponse(mapSlice(files, toBackup)), nil
}

func (s *Server) CreateBackup(ctx context.Context, _ CreateBackupRequestObject) (CreateBackupResponseObject, error) {
	f, err := s.Backups.Create(ctx, "manual")
	if err != nil {
		return nil, err
	}
	return CreateBackup201JSONResponse(toBackup(f)), nil
}

// ---------- project ----------

func (s *Server) projects(ctx context.Context, includeArchived bool) ([]Project, error) {
	q := s.q()
	rows, err := q.ListProjects(ctx, includeArchived)
	if err != nil {
		return nil, err
	}
	repos, err := q.ListProjectRepos(ctx)
	if err != nil {
		return nil, err
	}
	byProject := map[int64][]ProjectRepo{}
	for _, r := range repos {
		byProject[r.ProjectID] = append(byProject[r.ProjectID], toProjectRepo(r))
	}
	out := make([]Project, len(rows))
	for i, p := range rows {
		out[i] = toProject(p, byProject[p.ID])
	}
	return out, nil
}

func (s *Server) ListProjects(ctx context.Context, r ListProjectsRequestObject) (ListProjectsResponseObject, error) {
	out, err := s.projects(ctx, deref(r.Params.IncludeArchived))
	return ListProjects200JSONResponse(out), err
}

func (s *Server) CreateProject(ctx context.Context, r CreateProjectRequestObject) (CreateProjectResponseObject, error) {
	name := strings.TrimSpace(r.Body.Name)
	if name == "" {
		return nil, badRequest("nama project wajib diisi")
	}
	p, err := s.q().CreateProject(ctx, store.CreateProjectParams{Name: name, Color: r.Body.Color})
	if err != nil {
		return nil, err
	}
	return CreateProject201JSONResponse(toProject(p, nil)), nil
}

func (s *Server) UpdateProject(ctx context.Context, r UpdateProjectRequestObject) (UpdateProjectResponseObject, error) {
	p, err := s.q().UpdateProject(ctx, store.UpdateProjectParams{
		ID: r.Id, Name: trimPtr(r.Body.Name), Color: r.Body.Color, Archived: r.Body.Archived,
	})
	if err != nil {
		return nil, err
	}
	all, err := s.projects(ctx, true)
	if err != nil {
		return nil, err
	}
	for _, x := range all {
		if x.Id == p.ID {
			return UpdateProject200JSONResponse(x), nil
		}
	}
	return UpdateProject200JSONResponse(toProject(p, nil)), nil
}

func (s *Server) AddProjectRepo(ctx context.Context, r AddProjectRepoRequestObject) (AddProjectRepoResponseObject, error) {
	pattern := strings.TrimSpace(r.Body.Pattern)
	if !strings.Contains(pattern, "/") {
		return nil, badRequest("pola repo harus berbentuk owner/repo atau owner/prefix*")
	}
	if _, err := s.q().GetProject(ctx, r.Id); err != nil {
		return nil, err
	}
	repo, err := s.q().AddProjectRepo(ctx, store.AddProjectRepoParams{ProjectID: r.Id, Pattern: pattern})
	if err != nil {
		return nil, err
	}
	return AddProjectRepo201JSONResponse(toProjectRepo(repo)), nil
}

func (s *Server) DeleteProjectRepo(ctx context.Context, r DeleteProjectRepoRequestObject) (DeleteProjectRepoResponseObject, error) {
	err := s.q().DeleteProjectRepo(ctx, store.DeleteProjectRepoParams{ID: r.RepoId, ProjectID: r.Id})
	return DeleteProjectRepo204Response{}, err
}

// ---------- kategori ----------

func (s *Server) ListCategories(ctx context.Context, r ListCategoriesRequestObject) (ListCategoriesResponseObject, error) {
	rows, err := s.q().ListCategories(ctx, deref(r.Params.IncludeArchived))
	return ListCategories200JSONResponse(mapSlice(rows, toCategory)), err
}

func (s *Server) CreateCategory(ctx context.Context, r CreateCategoryRequestObject) (CreateCategoryResponseObject, error) {
	name := strings.TrimSpace(r.Body.Name)
	if name == "" {
		return nil, badRequest("nama kategori wajib diisi")
	}
	c, err := s.q().CreateCategory(ctx, store.CreateCategoryParams{
		Name: name, Color: r.Body.Color, Icon: r.Body.Icon, SortOrder: int32Ptr(r.Body.SortOrder),
	})
	if err != nil {
		return nil, err
	}
	return CreateCategory201JSONResponse(toCategory(c)), nil
}

func (s *Server) UpdateCategory(ctx context.Context, r UpdateCategoryRequestObject) (UpdateCategoryResponseObject, error) {
	c, err := s.q().UpdateCategory(ctx, store.UpdateCategoryParams{
		ID: r.Id, Name: trimPtr(r.Body.Name), Color: r.Body.Color, Icon: r.Body.Icon,
		SortOrder: int32Ptr(r.Body.SortOrder), Archived: r.Body.Archived,
	})
	if err != nil {
		return nil, err
	}
	return UpdateCategory200JSONResponse(toCategory(c)), nil
}

// ---------- orang ----------

func (s *Server) ListPeople(ctx context.Context, r ListPeopleRequestObject) (ListPeopleResponseObject, error) {
	rows, err := s.q().ListPeople(ctx, deref(r.Params.IncludeInactive))
	return ListPeople200JSONResponse(mapSlice(rows, toPerson)), err
}

func (s *Server) CreatePerson(ctx context.Context, r CreatePersonRequestObject) (CreatePersonResponseObject, error) {
	name := strings.TrimSpace(r.Body.Name)
	if name == "" {
		return nil, badRequest("nama wajib diisi")
	}
	p, err := s.q().CreatePerson(ctx, store.CreatePersonParams{
		Name: name, GithubLogin: trimPtr(r.Body.GithubLogin), Role: r.Body.Role, Notes: r.Body.Notes,
	})
	if err != nil {
		return nil, err
	}
	return CreatePerson201JSONResponse(toPerson(p)), nil
}

func (s *Server) UpdatePerson(ctx context.Context, r UpdatePersonRequestObject) (UpdatePersonResponseObject, error) {
	p, err := s.q().UpdatePerson(ctx, store.UpdatePersonParams{
		ID: r.Id, Name: trimPtr(r.Body.Name), GithubLogin: trimPtr(r.Body.GithubLogin),
		Role: r.Body.Role, Active: r.Body.Active, Notes: r.Body.Notes,
	})
	if err != nil {
		return nil, err
	}
	return UpdatePerson200JSONResponse(toPerson(p)), nil
}

// ---------- sprint ----------

func (s *Server) ListSprints(ctx context.Context, _ ListSprintsRequestObject) (ListSprintsResponseObject, error) {
	rows, err := s.Sprints.List(ctx)
	return ListSprints200JSONResponse(mapSlice(rows, toSprint)), err
}

func (s *Server) GetCurrentSprint(ctx context.Context, _ GetCurrentSprintRequestObject) (GetCurrentSprintResponseObject, error) {
	v, err := s.Sprints.Current(ctx)
	if err != nil {
		return nil, err
	}
	return GetCurrentSprint200JSONResponse(toSprint(v)), nil
}

func (s *Server) CreateSprint(ctx context.Context, r CreateSprintRequestObject) (CreateSprintResponseObject, error) {
	name := deref(r.Body.Name)
	if strings.TrimSpace(name) == "" {
		name = fmt.Sprintf("Sprint %d", r.Body.Number)
	}
	sp, err := s.q().CreateSprint(ctx, store.CreateSprintParams{
		Number: int32(r.Body.Number), Name: name,
		StartDate: r.Body.StartDate.Time, EndDate: r.Body.EndDate.Time, Goal: r.Body.Goal,
	})
	if err != nil {
		return nil, err
	}
	v, err := s.Sprints.ByNumber(ctx, int(sp.Number))
	if err != nil {
		return nil, err
	}
	return CreateSprint201JSONResponse(toSprint(v)), nil
}

func (s *Server) UpdateSprint(ctx context.Context, r UpdateSprintRequestObject) (UpdateSprintResponseObject, error) {
	p := store.UpdateSprintParams{ID: r.Id, Name: trimPtr(r.Body.Name), Goal: r.Body.Goal}
	if r.Body.StartDate != nil {
		p.StartDate = &r.Body.StartDate.Time
	}
	if r.Body.EndDate != nil {
		p.EndDate = &r.Body.EndDate.Time
	}
	shift := r.Body.ShiftFollowing == nil || *r.Body.ShiftFollowing
	sp, err := s.Sprints.Update(ctx, p, shift)
	if err != nil {
		return nil, err
	}
	v, err := s.Sprints.ByNumber(ctx, int(sp.Number))
	if err != nil {
		return nil, err
	}
	return UpdateSprint200JSONResponse(toSprint(v)), nil
}

// ---------- periode ----------

// resolvePeriod menerjemahkan period/from/to menjadi rentang tanggal (inklusif).
func (s *Server) resolvePeriod(ctx context.Context, period *string, from, to *openapi_types.Date) (*time.Time, *time.Time, error) {
	if period == nil || *period == "" {
		var f, t *time.Time
		if from != nil {
			f = &from.Time
		}
		if to != nil {
			t = &to.Time
		}
		return f, t, nil
	}
	kind, val, _ := strings.Cut(*period, ":")
	switch kind {
	case "sprint":
		var v sprint.View
		var err error
		if val == "current" {
			v, err = s.Sprints.Current(ctx)
		} else {
			n, convErr := strconv.Atoi(val)
			if convErr != nil {
				return nil, nil, badRequest("period sprint tidak valid: " + *period)
			}
			v, err = s.Sprints.ByNumber(ctx, n)
		}
		if err != nil {
			return nil, nil, err
		}
		return &v.StartDate, &v.EffectiveEnd, nil
	case "month":
		m, err := time.Parse("2006-01", val)
		if err != nil {
			return nil, nil, badRequest("period bulan harus month:YYYY-MM")
		}
		end := m.AddDate(0, 1, -1)
		return &m, &end, nil
	}
	return nil, nil, badRequest("period harus sprint:<nomor>, sprint:current, atau month:YYYY-MM")
}

func paging(page, perPage *int) (int, int) {
	p, pp := 1, 100
	if page != nil && *page > 0 {
		p = *page
	}
	if perPage != nil && *perPage > 0 && *perPage <= 500 {
		pp = *perPage
	}
	return p, pp
}

// ---------- kegiatan & PR ----------

func (s *Server) ListActivities(ctx context.Context, r ListActivitiesRequestObject) (ListActivitiesResponseObject, error) {
	from, to, err := s.resolvePeriod(ctx, r.Params.Period, r.Params.From, r.Params.To)
	if err != nil {
		return nil, err
	}
	page, per := paging(r.Params.Page, r.Params.PerPage)
	q := s.q()
	rows, err := q.ListActivities(ctx, store.ListActivitiesParams{
		FromDate: from, ToDate: to, ProjectID: r.Params.ProjectId, CategoryID: r.Params.CategoryId,
		OpenOnly: r.Params.Open, PersonID: r.Params.PersonId, Patterns: searchPatterns(r.Params.Q),
		Lim: int32(per), Off: int32((page - 1) * per),
	})
	if err != nil {
		return nil, err
	}
	items, err := activityOut(ctx, q, rows)
	if err != nil {
		return nil, err
	}
	return ListActivities200JSONResponse{Items: items, Page: page, PerPage: per}, nil
}

func (s *Server) ListPullRequests(ctx context.Context, r ListPullRequestsRequestObject) (ListPullRequestsResponseObject, error) {
	from, to, err := s.resolvePeriod(ctx, r.Params.Period, r.Params.From, r.Params.To)
	if err != nil {
		return nil, err
	}
	page, per := paging(r.Params.Page, r.Params.PerPage)
	var result *store.ReviewResult
	if r.Params.Result != nil {
		v := store.ReviewResult(*r.Params.Result)
		result = &v
	}
	var minRound *int32
	if r.Params.MinRound != nil {
		v := int32(*r.Params.MinRound)
		minRound = &v
	}
	author := emptyToNil(r.Params.Author)
	pats := searchPatterns(r.Params.Q)
	q := s.q()
	rows, err := q.ListPullRequests(ctx, store.ListPullRequestsParams{
		FromDate: from, ToDate: to, ProjectID: r.Params.ProjectId, Result: result, Author: author,
		MinRound: minRound, Patterns: pats, Lim: int32(per), Off: int32((page - 1) * per),
	})
	if err != nil {
		return nil, err
	}
	total, err := q.CountPullRequests(ctx, store.CountPullRequestsParams{
		FromDate: from, ToDate: to, ProjectID: r.Params.ProjectId, Result: result, Author: author,
		MinRound: minRound, Patterns: pats,
	})
	if err != nil {
		return nil, err
	}
	return ListPullRequests200JSONResponse{Items: mapSlice(rows, toPullRequest), Page: page, PerPage: per, Total: int(total)}, nil
}
