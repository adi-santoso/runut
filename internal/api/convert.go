package api

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/backup"
	"github.com/adi-santoso/runut/internal/notes"
	"github.com/adi-santoso/runut/internal/sprint"
	"github.com/adi-santoso/runut/internal/store"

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

func toActivity(a store.ListActivitiesRow, links []Link, people []PersonRef, progress []ActivityProgress) Activity {
	if progress == nil {
		progress = []ActivityProgress{}
	}
	if links == nil {
		links = []Link{}
	}
	if people == nil {
		people = []PersonRef{}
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
		Tags: tags, Source: string(a.Source), Links: links, People: people,
		EndDate: datePtr(a.EndDate), SpanEnd: date(a.SpanEnd), SpanDays: max(1, workdays(a.Date, a.SpanEnd)), Progress: progress,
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
		ProjectId: p.ProjectID, ProjectName: p.ProjectName, BaseRef: p.BaseRef, HeadRef: p.HeadRef, SyncedAt: p.SyncedAt,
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

func toDecision(d store.ListDecisionsRow, links []Link, people []PersonRef) Decision {
	if links == nil {
		links = []Link{}
	}
	if people == nil {
		people = []PersonRef{}
	}
	return Decision{
		Id: d.ID, Date: date(d.Date), ProjectId: d.ProjectID, ProjectName: d.ProjectName, Title: d.Title,
		Context: d.Context, Options: d.Options, Decision: d.Decision, Rationale: d.Rationale,
		Consequences: d.Consequences, Status: DecisionStatus(d.Status), SupersededById: d.SupersededByID,
		People: people, Links: links,
	}
}

func toPullRequestDetail(p PullRequest, reviews []store.PrReview, commits []store.PrCommit) PullRequestDetail {
	out := PullRequestDetail{
		Id: p.Id, Repo: p.Repo, Number: p.Number, Url: p.Url, Title: p.Title, AuthorLogin: p.AuthorLogin,
		ProjectId: p.ProjectId, ProjectName: p.ProjectName, BaseRef: p.BaseRef, HeadRef: p.HeadRef, SyncedAt: p.SyncedAt,
		ChangedFiles: p.ChangedFiles, CommitsCount: p.CommitsCount, Additions: p.Additions, Deletions: p.Deletions,
		ReviewDate: p.ReviewDate, Result: p.Result, ReviewRound: p.ReviewRound, MyCommentCount: p.MyCommentCount,
		ReviewMinutes: p.ReviewMinutes, Notes: p.Notes,
		Reviews: make([]PrReview, len(reviews)), Commits: make([]PrCommit, len(commits)),
	}
	if p.State != nil {
		st := PullRequestDetailState(*p.State)
		out.State = &st
	}
	for i, r := range reviews {
		out.Reviews[i] = PrReview{State: r.State, SubmittedAt: r.SubmittedAt, CommentCount: int(r.CommentCount)}
	}
	for i, c := range commits {
		short := c.Sha
		if len(short) > 7 {
			short = short[:7]
		}
		out.Commits[i] = PrCommit{Sha: c.Sha, ShortSha: short, Message: c.MessageHeadline, AuthorLogin: c.AuthorLogin,
			CommittedAt: c.CommittedAt, Url: c.Url}
	}
	return out
}

func toSyncRun(r store.SyncRun) SyncRun {
	return SyncRun{Id: r.ID, Trigger: r.Trigger, Since: datePtr(r.Since), Until: datePtr(r.Until), StartedAt: r.StartedAt,
		FinishedAt: r.FinishedAt, Found: intPtr(r.Found), Added: intPtr(r.Added), Updated: intPtr(r.Updated), Error: r.Error}
}

// ---------- catatan ----------

func toNoteSummary(r store.ListNotesRow) NoteSummary {
	return NoteSummary{Id: r.ID, ParentId: r.ParentID, Position: r.Position, Title: r.Title, Icon: r.Icon,
		ProjectId: r.ProjectID, UpdatedAt: r.UpdatedAt, HasChildren: r.HasChildren,
		Snippet: notes.Snippet(r.SnippetSrc, snippetLen), IsTemplate: r.IsTemplate, IsBuiltin: r.IsBuiltin, PinnedAt: r.PinnedAt, PinnedPosition: r.PinnedPosition, OpenedAt: r.OpenedAt}
}

func toNote(r store.GetNoteRow, ancestors []store.NoteAncestorsRow) (Note, error) {
	var content *[]map[string]interface{}
	if r.Content != nil {
		var blocks []map[string]interface{}
		if err := json.Unmarshal(r.Content, &blocks); err != nil {
			return Note{}, fmt.Errorf("isi catatan %d bukan array blok: %w", r.ID, err)
		}
		if blocks == nil {
			blocks = []map[string]interface{}{}
		}
		content = &blocks
	}
	var cover *NoteCover
	if len(r.Cover) > 0 && string(r.Cover) != "null" {
		var value NoteCover
		if err := json.Unmarshal(r.Cover, &value); err != nil {
			return Note{}, fmt.Errorf("cover catatan %d tidak valid: %w", r.ID, err)
		}
		cover = &value
	}
	return Note{
		Id: r.ID, ParentId: r.ParentID, Position: r.Position, Title: r.Title, Icon: r.Icon, ProjectId: r.ProjectID,
		UpdatedAt: r.UpdatedAt, HasChildren: r.HasChildren, Snippet: notes.Snippet(r.ContentText, snippetLen), IsTemplate: r.IsTemplate, IsBuiltin: r.BuiltinKey != nil, PinnedAt: r.PinnedAt, PinnedPosition: r.PinnedPosition, OpenedAt: r.OpenedAt,
		Content: content, ContentMd: r.ContentMd, MdAppendix: r.MdAppendix, Cover: cover, Version: int(r.Version), Source: NoteSource(r.Source),
		CreatedAt: r.CreatedAt,
		Breadcrumbs: mapSlice(ancestors, func(a store.NoteAncestorsRow) NoteBreadcrumb {
			return NoteBreadcrumb{Id: a.ID, Title: a.Title, Icon: a.Icon}
		}),
	}, nil
}
