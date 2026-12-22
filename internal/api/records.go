package api

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/prsync"
	"github.com/adi-santoso/runut/internal/quickparse"
	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ---------- kegiatan ----------

// activityOut melengkapi baris kegiatan dengan link dan orang yang terlibat.
func activityOut(ctx context.Context, q *store.Queries, rows []store.ListActivitiesRow) ([]Activity, error) {
	ids := make([]int64, len(rows))
	for i, a := range rows {
		ids[i] = a.ID
	}
	links, err := q.ListLinks(ctx, store.ListLinksParams{EntityType: store.LinkEntityActivity, Ids: ids})
	if err != nil {
		return nil, err
	}
	people, err := q.ListActivityPeople(ctx, ids)
	if err != nil {
		return nil, err
	}
	progress, err := q.ListActivityProgress(ctx, ids)
	if err != nil {
		return nil, err
	}
	byProgress := map[int64][]ActivityProgress{}
	for _, p := range progress {
		byProgress[p.ActivityID] = append(byProgress[p.ActivityID], ActivityProgress{Id: p.ID, Date: date(p.Date), Note: p.Note,
			Source: string(p.Source), CreatedAt: p.CreatedAt})
	}
	byLink := map[int64][]Link{}
	for _, l := range links {
		byLink[l.EntityID] = append(byLink[l.EntityID], Link{Url: l.Url, Label: l.Label})
	}
	byPerson := map[int64][]PersonRef{}
	for _, p := range people {
		byPerson[p.ActivityID] = append(byPerson[p.ActivityID], PersonRef{Id: p.ID, Name: p.Name, GithubLogin: p.GithubLogin})
	}
	out := make([]Activity, len(rows))
	for i, a := range rows {
		out[i] = toActivity(a, byLink[a.ID], byPerson[a.ID], byProgress[a.ID])
	}
	return out, nil
}

func (s *Server) loadActivity(ctx context.Context, q *store.Queries, id int64) (Activity, error) {
	row, err := q.GetActivity(ctx, id)
	if err != nil {
		return Activity{}, err
	}
	out, err := activityOut(ctx, q, []store.ListActivitiesRow{store.ListActivitiesRow(row)})
	if err != nil {
		return Activity{}, err
	}
	return out[0], nil
}

func parseClock(s *string, field string) (pgtype.Time, error) {
	if s == nil || *s == "" {
		return pgtype.Time{}, nil
	}
	t, err := time.Parse("15:04", *s)
	if err != nil {
		return pgtype.Time{}, badRequest(field + " harus berformat HH:MM")
	}
	return pgtype.Time{Microseconds: int64(t.Hour()*60+t.Minute()) * 60_000_000, Valid: true}, nil
}

// activityParams memvalidasi input dan menerapkan aturan: status default done,
// durasi dihitung dari jam bila kosong, completed_at diisi untuk yang done.
func (s *Server) activityParams(in ActivityInput) (store.CreateActivityParams, error) {
	var p store.CreateActivityParams
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return p, badRequest("judul kegiatan wajib diisi")
	}
	start, err := parseClock(in.StartTime, "start_time")
	if err != nil {
		return p, err
	}
	end, err := parseClock(in.EndTime, "end_time")
	if err != nil {
		return p, err
	}
	if start.Valid != end.Valid && end.Valid {
		return p, badRequest("end_time butuh start_time")
	}
	duration := int32Ptr(in.DurationMin)
	if start.Valid && end.Valid {
		if end.Microseconds < start.Microseconds {
			return p, badRequest("jam selesai sebelum jam mulai")
		}
		if duration == nil {
			d := int32((end.Microseconds - start.Microseconds) / 60_000_000)
			duration = &d
		}
	}
	status := store.ActivityStatusDone
	if in.Status != nil {
		status = store.ActivityStatus(*in.Status)
	}
	var priority *store.PriorityLevel
	if in.Priority != nil {
		v := store.PriorityLevel(*in.Priority)
		priority = &v
	}
	tags := deref(in.Tags)
	if tags == nil {
		tags = []string{}
	}
	source := store.EntrySourceApi
	if in.Source != nil {
		source = store.EntrySource(*in.Source)
	}
	var deadline *time.Time
	if in.Deadline != nil {
		deadline = &in.Deadline.Time
	}
	var endDate *time.Time
	if in.EndDate != nil {
		if in.EndDate.Time.Before(in.Date.Time) {
			return p, badRequest("tanggal selesai tidak boleh sebelum tanggal mulai")
		}
		if !in.EndDate.Time.Equal(in.Date.Time) {
			endDate = &in.EndDate.Time
		}
	}
	var completed *time.Time
	if status == store.ActivityStatusDone {
		now := time.Now()
		last := in.Date.Time
		if endDate != nil {
			last = *endDate
		}
		if last.Before(s.today()) { // dicatat belakangan: anggap selesai sore hari terakhirnya
			now = time.Date(last.Year(), last.Month(), last.Day(), 17, 0, 0, 0, s.Loc)
		}
		completed = &now
	}
	return store.CreateActivityParams{
		Date: in.Date.Time, StartTime: start, EndTime: end, DurationMin: duration, ProjectID: in.ProjectId,
		CategoryID: in.CategoryId, Title: title, Notes: emptyToNil(in.Notes), Status: status, Priority: priority,
		Deadline: deadline, CompletedAt: completed, Tags: tags, Source: source, EndDate: endDate,
	}, nil
}

// saveRelations mengganti link dan orang milik satu entitas.
func saveRelations(ctx context.Context, q *store.Queries, kind store.LinkEntity, id int64, links *[]LinkInput, personIDs *[]int64) error {
	if links != nil {
		if err := q.DeleteLinks(ctx, store.DeleteLinksParams{EntityType: kind, EntityID: id}); err != nil {
			return err
		}
		for _, l := range *links {
			if strings.TrimSpace(l.Url) == "" {
				continue
			}
			if _, err := q.CreateLink(ctx, store.CreateLinkParams{EntityType: kind, EntityID: id, Url: strings.TrimSpace(l.Url), Label: emptyToNil(l.Label)}); err != nil {
				return err
			}
		}
	}
	if personIDs != nil {
		var err error
		switch kind {
		case store.LinkEntityActivity:
			err = q.ClearActivityPeople(ctx, id)
		case store.LinkEntityDecision:
			err = q.ClearDecisionPeople(ctx, id)
		}
		if err != nil {
			return err
		}
		for _, pid := range *personIDs {
			switch kind {
			case store.LinkEntityActivity:
				err = q.AddActivityPerson(ctx, store.AddActivityPersonParams{ActivityID: id, PersonID: pid})
			case store.LinkEntityDecision:
				err = q.AddDecisionPerson(ctx, store.AddDecisionPersonParams{DecisionID: id, PersonID: pid})
			}
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Server) createActivity(ctx context.Context, in ActivityInput) (Activity, error) {
	p, err := s.activityParams(in)
	if err != nil {
		return Activity{}, err
	}
	var out Activity
	err = s.inTx(ctx, func(q *store.Queries) error {
		row, err := q.CreateActivity(ctx, p)
		if err != nil {
			return err
		}
		if err := saveRelations(ctx, q, store.LinkEntityActivity, row.ID, in.Links, in.PersonIds); err != nil {
			return err
		}
		out, err = s.loadActivity(ctx, q, row.ID)
		return err
	})
	return out, err
}

func (s *Server) CreateActivity(ctx context.Context, r CreateActivityRequestObject) (CreateActivityResponseObject, error) {
	a, err := s.createActivity(ctx, *r.Body)
	if err != nil {
		return nil, err
	}
	return CreateActivity201JSONResponse(a), nil
}

func (s *Server) GetActivity(ctx context.Context, r GetActivityRequestObject) (GetActivityResponseObject, error) {
	a, err := s.loadActivity(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return GetActivity200JSONResponse(a), nil
}

func (s *Server) UpdateActivity(ctx context.Context, r UpdateActivityRequestObject) (UpdateActivityResponseObject, error) {
	p, err := s.activityParams(*r.Body)
	if err != nil {
		return nil, err
	}
	var out Activity
	err = s.inTx(ctx, func(q *store.Queries) error {
		if _, err := q.UpdateActivity(ctx, store.UpdateActivityParams{
			ID: r.Id, Date: p.Date, StartTime: p.StartTime, EndTime: p.EndTime, DurationMin: p.DurationMin,
			ProjectID: p.ProjectID, CategoryID: p.CategoryID, Title: p.Title, Notes: p.Notes, Status: p.Status,
			Priority: p.Priority, Deadline: p.Deadline, Tags: p.Tags, EndDate: p.EndDate,
		}); err != nil {
			return err
		}
		links, people := r.Body.Links, r.Body.PersonIds
		if links == nil { // PUT: tanpa field = kosongkan
			links = &[]LinkInput{}
		}
		if people == nil {
			people = &[]int64{}
		}
		if err := saveRelations(ctx, q, store.LinkEntityActivity, r.Id, links, people); err != nil {
			return err
		}
		out, err = s.loadActivity(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return UpdateActivity200JSONResponse(out), nil
}

func (s *Server) DeleteActivity(ctx context.Context, r DeleteActivityRequestObject) (DeleteActivityResponseObject, error) {
	n, err := s.q().SoftDeleteActivity(ctx, r.Id)
	if err == nil && n == 0 {
		err = pgx.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	return DeleteActivity204Response{}, nil
}

func (s *Server) RestoreActivity(ctx context.Context, r RestoreActivityRequestObject) (RestoreActivityResponseObject, error) {
	n, err := s.q().RestoreActivity(ctx, r.Id)
	if err == nil && n == 0 {
		err = pgx.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	a, err := s.loadActivity(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return RestoreActivity200JSONResponse(a), nil
}

func (s *Server) CompleteActivity(ctx context.Context, r CompleteActivityRequestObject) (CompleteActivityResponseObject, error) {
	if _, err := s.q().CompleteActivity(ctx, r.Id); err != nil {
		return nil, err
	}
	a, err := s.loadActivity(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return CompleteActivity200JSONResponse(a), nil
}

func (s *Server) DuplicateActivity(ctx context.Context, r DuplicateActivityRequestObject) (DuplicateActivityResponseObject, error) {
	src, err := s.loadActivity(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	in := ActivityInput{
		Date: date(s.today()), StartTime: src.StartTime, EndTime: src.EndTime, DurationMin: src.DurationMin,
		ProjectId: src.ProjectId, CategoryId: src.CategoryId, Title: src.Title, Notes: src.Notes,
		Priority: src.Priority, Tags: &src.Tags,
	}
	if r.Body != nil && r.Body.Date != nil {
		in.Date = *r.Body.Date
	}
	st := src.Status
	in.Status = &st
	links := make([]LinkInput, len(src.Links))
	for i, l := range src.Links {
		links[i] = LinkInput{Url: l.Url, Label: l.Label}
	}
	ids := make([]int64, len(src.People))
	for i, p := range src.People {
		ids[i] = p.Id
	}
	in.Links, in.PersonIds = &links, &ids
	a, err := s.createActivity(ctx, in)
	if err != nil {
		return nil, err
	}
	return DuplicateActivity201JSONResponse(a), nil
}

// ---------- progres harian ----------

// progressParams memvalidasi catatan progres terhadap tanggal mulai kegiatan.
func (s *Server) progressParams(ctx context.Context, q *store.Queries, id int64, in ProgressInput) (time.Time, string, error) {
	cur, err := q.GetActivity(ctx, id)
	if err != nil {
		return time.Time{}, "", err
	}
	note := strings.TrimSpace(in.Note)
	if note == "" {
		return time.Time{}, "", badRequest("catatan progres wajib diisi")
	}
	day := s.today()
	if in.Date != nil {
		day = in.Date.Time
	}
	if day.Before(cur.Date) {
		return time.Time{}, "", badRequest("tanggal progres tidak boleh sebelum tanggal mulai kegiatan (" + tanggal(cur.Date) + ")")
	}
	return day, note, nil
}

func (s *Server) AddActivityProgress(ctx context.Context, r AddActivityProgressRequestObject) (AddActivityProgressResponseObject, error) {
	var out Activity
	err := s.inTx(ctx, func(q *store.Queries) error {
		day, note, err := s.progressParams(ctx, q, r.Id, *r.Body)
		if err != nil {
			return err
		}
		source := store.EntrySourceApi
		if r.Body.Source != nil {
			source = store.EntrySource(*r.Body.Source)
		}
		if _, err := q.CreateActivityProgress(ctx, store.CreateActivityProgressParams{ActivityID: r.Id, Date: day, Note: note, Source: source}); err != nil {
			return err
		}
		if err := q.StartActivity(ctx, r.Id); err != nil {
			return err
		}
		out, err = s.loadActivity(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return AddActivityProgress201JSONResponse(out), nil
}

func (s *Server) UpdateActivityProgress(ctx context.Context, r UpdateActivityProgressRequestObject) (UpdateActivityProgressResponseObject, error) {
	var out Activity
	err := s.inTx(ctx, func(q *store.Queries) error {
		day, note, err := s.progressParams(ctx, q, r.Id, *r.Body)
		if err != nil {
			return err
		}
		n, err := q.UpdateActivityProgress(ctx, store.UpdateActivityProgressParams{ActivityID: r.Id, ID: r.ProgressId, Date: day, Note: note})
		if err == nil && n == 0 {
			err = pgx.ErrNoRows
		}
		if err != nil {
			return err
		}
		out, err = s.loadActivity(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return UpdateActivityProgress200JSONResponse(out), nil
}

func (s *Server) DeleteActivityProgress(ctx context.Context, r DeleteActivityProgressRequestObject) (DeleteActivityProgressResponseObject, error) {
	q := s.q()
	n, err := q.DeleteActivityProgress(ctx, store.DeleteActivityProgressParams{ActivityID: r.Id, ID: r.ProgressId})
	if err == nil && n == 0 {
		err = pgx.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	a, err := s.loadActivity(ctx, q, r.Id)
	if err != nil {
		return nil, err
	}
	return DeleteActivityProgress200JSONResponse(a), nil
}

// ---------- catat cepat ----------

func (s *Server) parseQuick(ctx context.Context, in QuickInput) (QuickParse, error) {
	q := s.q()
	projects, err := q.ListProjects(ctx, false)
	if err != nil {
		return QuickParse{}, err
	}
	cats, err := q.ListCategories(ctx, false)
	if err != nil {
		return QuickParse{}, err
	}
	people, err := q.ListPeople(ctx, false)
	if err != nil {
		return QuickParse{}, err
	}
	named := func(id int64, name string, alias *string) quickparse.Named {
		return quickparse.Named{ID: id, Name: name, Alias: deref(alias)}
	}
	var np, nc, npe []quickparse.Named
	for _, p := range projects {
		np = append(np, named(p.ID, p.Name, nil))
	}
	for _, c := range cats {
		nc = append(nc, named(c.ID, c.Name, nil))
	}
	for _, p := range people {
		npe = append(npe, named(p.ID, p.Name, p.GithubLogin))
	}
	r := quickparse.Parse(in.Text, s.today(), np, nc, npe)

	input := ActivityInput{Date: date(r.Date), Title: r.Title, CategoryId: r.CategoryID, ProjectId: r.ProjectID, DurationMin: r.DurationMin}
	if r.StartTime != "" {
		input.StartTime, input.EndTime = &r.StartTime, &r.EndTime
	}
	st := ActivityStatus(r.Status)
	input.Status = &st
	if r.Priority != "" {
		pr := Priority(r.Priority)
		input.Priority = &pr
	}
	if len(r.PersonIDs) > 0 {
		ids := r.PersonIDs
		input.PersonIds = &ids
	}
	if in.Source != nil {
		src := ActivityInputSource(*in.Source)
		input.Source = &src
	}
	tokens := make([]QuickToken, len(r.Tokens))
	for i, t := range r.Tokens {
		ok := t.OK
		tokens[i] = QuickToken{Text: t.Text, Kind: QuickTokenKind(t.Kind), Ok: &ok}
	}
	out := QuickParse{Input: input, Tokens: tokens, Warnings: r.Warnings}
	if r.Warnings == nil {
		out.Warnings = []string{}
	}
	if r.ProjectName != "" {
		out.ProjectName = &r.ProjectName
	}
	if r.Category != "" {
		out.CategoryName = &r.Category
	}
	return out, nil
}

func (s *Server) ParseQuick(ctx context.Context, r ParseQuickRequestObject) (ParseQuickResponseObject, error) {
	p, err := s.parseQuick(ctx, *r.Body)
	if err != nil {
		return nil, err
	}
	return ParseQuick200JSONResponse(p), nil
}

func (s *Server) CreateQuick(ctx context.Context, r CreateQuickRequestObject) (CreateQuickResponseObject, error) {
	p, err := s.parseQuick(ctx, *r.Body)
	if err != nil {
		return nil, err
	}
	for _, t := range p.Tokens {
		if t.Ok != nil && !*t.Ok {
			return nil, badRequest("ada bagian yang tidak dikenali: " + strings.Join(p.Warnings, "; "))
		}
	}
	a, err := s.createActivity(ctx, p.Input)
	if err != nil {
		return nil, err
	}
	return CreateQuick201JSONResponse{Activity: a, Parsed: p}, nil
}

// ---------- keputusan teknis ----------

func decisionOut(ctx context.Context, q *store.Queries, rows []store.ListDecisionsRow) ([]Decision, error) {
	ids := make([]int64, len(rows))
	for i, d := range rows {
		ids[i] = d.ID
	}
	links, err := q.ListLinks(ctx, store.ListLinksParams{EntityType: store.LinkEntityDecision, Ids: ids})
	if err != nil {
		return nil, err
	}
	people, err := q.ListDecisionPeople(ctx, ids)
	if err != nil {
		return nil, err
	}
	byLink := map[int64][]Link{}
	for _, l := range links {
		byLink[l.EntityID] = append(byLink[l.EntityID], Link{Url: l.Url, Label: l.Label})
	}
	byPerson := map[int64][]PersonRef{}
	for _, p := range people {
		byPerson[p.DecisionID] = append(byPerson[p.DecisionID], PersonRef{Id: p.ID, Name: p.Name, GithubLogin: p.GithubLogin})
	}
	out := make([]Decision, len(rows))
	for i, d := range rows {
		out[i] = toDecision(d, byLink[d.ID], byPerson[d.ID])
	}
	return out, nil
}

func (s *Server) loadDecision(ctx context.Context, q *store.Queries, id int64) (Decision, error) {
	row, err := q.GetDecision(ctx, id)
	if err != nil {
		return Decision{}, err
	}
	out, err := decisionOut(ctx, q, []store.ListDecisionsRow{store.ListDecisionsRow(row)})
	if err != nil {
		return Decision{}, err
	}
	return out[0], nil
}

func decisionParams(in DecisionInput) (store.CreateDecisionParams, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return store.CreateDecisionParams{}, badRequest("judul keputusan wajib diisi")
	}
	status := store.DecisionStatusAccepted
	if in.Status != nil {
		status = store.DecisionStatus(*in.Status)
	}
	source := store.EntrySourceApi
	if in.Source != nil {
		source = store.EntrySource(*in.Source)
	}
	return store.CreateDecisionParams{
		Date: in.Date.Time, ProjectID: in.ProjectId, Title: title, Context: emptyToNil(in.Context),
		Options: emptyToNil(in.Options), Decision: emptyToNil(in.Decision), Rationale: emptyToNil(in.Rationale),
		Consequences: emptyToNil(in.Consequences), Status: status, SupersededByID: in.SupersededById, Source: source,
	}, nil
}

func (s *Server) ListDecisions(ctx context.Context, r ListDecisionsRequestObject) (ListDecisionsResponseObject, error) {
	from, to, err := s.resolvePeriod(ctx, r.Params.Period, r.Params.From, r.Params.To)
	if err != nil {
		return nil, err
	}
	page, per := paging(r.Params.Page, r.Params.PerPage)
	q := s.q()
	rows, err := q.ListDecisions(ctx, store.ListDecisionsParams{
		FromDate: from, ToDate: to, ProjectID: r.Params.ProjectId, Q: emptyToNil(r.Params.Q),
		Lim: int32(per), Off: int32((page - 1) * per),
	})
	if err != nil {
		return nil, err
	}
	items, err := decisionOut(ctx, q, rows)
	if err != nil {
		return nil, err
	}
	return ListDecisions200JSONResponse{Items: items, Page: page, PerPage: per}, nil
}

func (s *Server) CreateDecision(ctx context.Context, r CreateDecisionRequestObject) (CreateDecisionResponseObject, error) {
	p, err := decisionParams(*r.Body)
	if err != nil {
		return nil, err
	}
	var out Decision
	err = s.inTx(ctx, func(q *store.Queries) error {
		row, err := q.CreateDecision(ctx, p)
		if err != nil {
			return err
		}
		if err := saveRelations(ctx, q, store.LinkEntityDecision, row.ID, r.Body.Links, r.Body.PersonIds); err != nil {
			return err
		}
		out, err = s.loadDecision(ctx, q, row.ID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return CreateDecision201JSONResponse(out), nil
}

func (s *Server) GetDecision(ctx context.Context, r GetDecisionRequestObject) (GetDecisionResponseObject, error) {
	d, err := s.loadDecision(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return GetDecision200JSONResponse(d), nil
}

func (s *Server) UpdateDecision(ctx context.Context, r UpdateDecisionRequestObject) (UpdateDecisionResponseObject, error) {
	p, err := decisionParams(*r.Body)
	if err != nil {
		return nil, err
	}
	var out Decision
	err = s.inTx(ctx, func(q *store.Queries) error {
		if _, err := q.UpdateDecision(ctx, store.UpdateDecisionParams{
			ID: r.Id, Date: p.Date, ProjectID: p.ProjectID, Title: p.Title, Context: p.Context, Options: p.Options,
			Decision: p.Decision, Rationale: p.Rationale, Consequences: p.Consequences, Status: p.Status,
			SupersededByID: p.SupersededByID,
		}); err != nil {
			return err
		}
		links, people := r.Body.Links, r.Body.PersonIds
		if links == nil {
			links = &[]LinkInput{}
		}
		if people == nil {
			people = &[]int64{}
		}
		if err := saveRelations(ctx, q, store.LinkEntityDecision, r.Id, links, people); err != nil {
			return err
		}
		out, err = s.loadDecision(ctx, q, r.Id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return UpdateDecision200JSONResponse(out), nil
}

func (s *Server) DeleteDecision(ctx context.Context, r DeleteDecisionRequestObject) (DeleteDecisionResponseObject, error) {
	n, err := s.q().SoftDeleteDecision(ctx, r.Id)
	if err == nil && n == 0 {
		err = pgx.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	return DeleteDecision204Response{}, nil
}

func (s *Server) RestoreDecision(ctx context.Context, r RestoreDecisionRequestObject) (RestoreDecisionResponseObject, error) {
	n, err := s.q().RestoreDecision(ctx, r.Id)
	if err == nil && n == 0 {
		err = pgx.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	d, err := s.loadDecision(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return RestoreDecision200JSONResponse(d), nil
}

// ---------- PR ----------

func (s *Server) loadPullRequest(ctx context.Context, q *store.Queries, id int64) (PullRequestDetail, error) {
	row, err := q.GetPullRequest(ctx, id)
	if err != nil {
		return PullRequestDetail{}, err
	}
	reviews, err := q.ListPrReviews(ctx, id)
	if err != nil {
		return PullRequestDetail{}, err
	}
	commits, err := q.ListPrCommits(ctx, id)
	if err != nil {
		return PullRequestDetail{}, err
	}
	return toPullRequestDetail(toPullRequest(store.ListPullRequestsRow(row)), reviews, commits), nil
}

func (s *Server) GetPullRequest(ctx context.Context, r GetPullRequestRequestObject) (GetPullRequestResponseObject, error) {
	pr, err := s.loadPullRequest(ctx, s.q(), r.Id)
	if err != nil {
		return nil, err
	}
	return GetPullRequest200JSONResponse(pr), nil
}

// UpdatePullRequest: field yang tidak dikirim dibiarkan; notes "" dan review_minutes 0 mengosongkan.
func (s *Server) UpdatePullRequest(ctx context.Context, r UpdatePullRequestRequestObject) (UpdatePullRequestResponseObject, error) {
	q := s.q()
	cur, err := q.GetPullRequest(ctx, r.Id)
	if err != nil {
		return nil, err
	}
	notes, minutes := cur.Notes, cur.ReviewMinutes
	if r.Body.Notes != nil {
		notes = emptyToNil(r.Body.Notes)
	}
	if r.Body.ReviewMinutes != nil {
		minutes = int32Ptr(r.Body.ReviewMinutes)
		if *r.Body.ReviewMinutes == 0 {
			minutes = nil
		}
	}
	if _, err := q.UpdatePullRequestManual(ctx, store.UpdatePullRequestManualParams{
		ID: r.Id, Notes: notes, ReviewMinutes: minutes, ProjectID: r.Body.ProjectId,
	}); err != nil {
		return nil, err
	}
	pr, err := s.loadPullRequest(ctx, q, r.Id)
	if err != nil {
		return nil, err
	}
	return UpdatePullRequest200JSONResponse(pr), nil
}

// ---------- sync GitHub ----------

func (s *Server) SyncGithub(ctx context.Context, r SyncGithubRequestObject) (SyncGithubResponseObject, error) {
	var since, until *time.Time
	if r.Body != nil {
		if r.Body.Since != nil {
			since = &r.Body.Since.Time
		}
		if r.Body.Until != nil {
			until = &r.Body.Until.Time
		}
	}
	run, err := s.Sync.Run(ctx, "api", since, until)
	if errors.Is(err, prsync.ErrBusy) {
		return nil, &httpError{status: 409, title: "Sync sedang berjalan", detail: "tunggu sync sebelumnya selesai"}
	}
	if err != nil && run.ID == 0 {
		return nil, err
	}
	return SyncGithub200JSONResponse(toSyncRun(run)), nil // error GitHub tercatat di field error
}

func (s *Server) ListSyncRuns(ctx context.Context, _ ListSyncRunsRequestObject) (ListSyncRunsResponseObject, error) {
	runs, err := s.q().ListSyncRuns(ctx, 20)
	return ListSyncRuns200JSONResponse(mapSlice(runs, toSyncRun)), err
}

// ---------- util ----------

func (s *Server) inTx(ctx context.Context, fn func(q *store.Queries) error) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := fn(store.New(tx)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func emptyToNil(s *string) *string {
	if s == nil || strings.TrimSpace(*s) == "" {
		return nil
	}
	t := strings.TrimSpace(*s)
	return &t
}
