package api

import (
	"fmt"
	"strings"
	"time"

	"catatanku/internal/backup"
	"catatanku/internal/sprint"
	"catatanku/internal/store"

	"github.com/jackc/pgx/v5/pgtype"
	openapi_types "github.com/oapi-codegen/runtime/types"
)

func date(t time.Time) openapi_types.Date { return openapi_types.Date{Time: t} }

func datePtr(t *time.Time) *openapi_types.Date {
	if t == nil {
		return nil
	}
	d := date(*t)
	return &d
}

func deref[T any](p *T) T {
	var zero T
	if p == nil {
		return zero
	}
	return *p
}

func mapSlice[A, B any](in []A, f func(A) B) []B {
	out := make([]B, len(in))
	for i, v := range in {
		out[i] = f(v)
	}
	return out
}

func trimPtr(s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	return &t
}

func int32Ptr(i *int) *int32 {
	if i == nil {
		return nil
	}
	v := int32(*i)
	return &v
}

func intPtr(i *int32) *int {
	if i == nil {
		return nil
	}
	v := int(*i)
	return &v
}

// clock mengubah kolom time PostgreSQL menjadi "HH:MM".
func clock(t pgtype.Time) *string {
	if !t.Valid {
		return nil
	}
	m := t.Microseconds / 60_000_000
	s := fmt.Sprintf("%02d:%02d", m/60, m%60)
	return &s
}

func toProject(p store.Project, repos []ProjectRepo) Project {
	if repos == nil {
		repos = []ProjectRepo{}
	}
	return Project{Id: p.ID, Name: p.Name, Color: p.Color, Archived: p.ArchivedAt != nil, Repos: repos}
}

func toProjectRepo(r store.ProjectRepo) ProjectRepo {
	return ProjectRepo{Id: r.ID, ProjectId: r.ProjectID, Pattern: r.Pattern}
}

func toCategory(c store.Category) Category {
	return Category{Id: c.ID, Name: c.Name, Color: c.Color, Icon: c.Icon, SortOrder: int(c.SortOrder),
		IsSystem: c.IsSystem, Archived: c.ArchivedAt != nil}
}

func toPerson(p store.Person) Person {
	return Person{Id: p.ID, Name: p.Name, GithubLogin: p.GithubLogin, Role: p.Role, Active: p.Active, Notes: p.Notes}
}

func toSprint(v sprint.View) Sprint {
	return Sprint{Id: v.ID, Number: int(v.Number), Name: v.Name, StartDate: date(v.StartDate), EndDate: date(v.EndDate),
		EffectiveEnd: date(v.EffectiveEnd), Goal: v.Goal, IsCurrent: v.IsCurrent}
}

func toBackup(f backup.File) Backup {
	return Backup{File: f.Name, SizeBytes: f.SizeBytes, CreatedAt: f.CreatedAt}
}

func toActivity(a store.ListActivitiesRow, links []Link) Activity {
	if links == nil {
		links = []Link{}
	}
	tags := a.Tags
	if tags == nil {
		tags = []string{}
	}
	out := Activity{
		Id: a.ID, Date: date(a.Date), StartTime: clock(a.StartTime), EndTime: clock(a.EndTime),
		DurationMin: intPtr(a.DurationMin), ProjectId: a.ProjectID, ProjectName: a.ProjectName,
		CategoryId: a.CategoryID, CategoryName: a.CategoryName, Title: a.Title, Notes: a.Notes,
		Status: ActivityStatus(a.Status), Deadline: datePtr(a.Deadline), CompletedAt: a.CompletedAt,
		Tags: tags, Source: string(a.Source), Links: links,
	}
	if a.Priority != nil {
		p := Priority(*a.Priority)
		out.Priority = &p
	}
	return out
}

func toPullRequest(p store.ListPullRequestsRow) PullRequest {
	out := PullRequest{
		Id: p.ID, Repo: p.Repo, Number: int(p.Number), Url: p.Url, Title: p.Title, AuthorLogin: p.AuthorLogin,
		ProjectId: p.ProjectID, ProjectName: p.ProjectName, BaseRef: p.BaseRef,
		ChangedFiles: intPtr(p.ChangedFiles), CommitsCount: intPtr(p.CommitsCount),
		Additions: intPtr(p.Additions), Deletions: intPtr(p.Deletions),
		ReviewDate: date(p.ReviewDate), Result: ReviewResult(p.Result), ReviewRound: int(p.ReviewRound),
		MyCommentCount: int(p.MyCommentCount), ReviewMinutes: intPtr(p.ReviewMinutes), Notes: p.Notes,
	}
	if p.State != nil {
		st := PullRequestState(*p.State)
		out.State = &st
	}
	return out
}
