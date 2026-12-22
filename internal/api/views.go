package api

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/sprint"
	"github.com/adi-santoso/runut/internal/store"
	"github.com/adi-santoso/runut/internal/trash"

	"github.com/jackc/pgx/v5"
	openapi_types "github.com/oapi-codegen/runtime/types"
)

const noLimit = 100_000

var bulan = [...]string{"", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
	"September", "Oktober", "November", "Desember"}
var bulanPendek = [...]string{"", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}

func tanggal(t time.Time) string {
	return fmt.Sprintf("%d %s %d", t.Day(), bulanPendek[t.Month()], t.Year())
}

func workdays(from, to time.Time) int {
	n := 0
	for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
		if d.Weekday() != time.Saturday && d.Weekday() != time.Sunday {
			n++
		}
	}
	return n
}

func (s *Server) periodInfo(kind PeriodInfoKind, from, to time.Time, label string, sp *sprint.View) PeriodInfo {
	today := s.today()
	end := to
	if sp != nil {
		end = sp.EndDate
	}
	p := PeriodInfo{Kind: kind, From: date(from), To: date(to), Label: label,
		Running: !today.Before(from) && !today.After(to), Workdays: workdays(from, end)}
	if sp != nil {
		v := toSprint(*sp)
		p.Sprint = &v
	}
	return p
}

func (s *Server) sprintPeriod(v sprint.View) PeriodInfo {
	return s.periodInfo(PeriodInfoKindSprint, v.StartDate, v.EffectiveEnd, v.Name, &v)
}

func (s *Server) monthPeriod(m time.Time) PeriodInfo {
	return s.periodInfo(PeriodInfoKindMonth, m, m.AddDate(0, 1, -1), fmt.Sprintf("%s %d", bulan[m.Month()], m.Year()), nil)
}

func (s *Server) customPeriod(from, to time.Time) PeriodInfo {
	return s.periodInfo(PeriodInfoKindCustom, from, to, tanggal(from)+" – "+tanggal(to), nil)
}

// period menerjemahkan parameter periode menjadi rentang berlabel + periode pembanding sebelumnya.
// Tanpa parameter: sprint berjalan, atau `defaultDays` hari terakhir bila > 0.
func (s *Server) period(ctx context.Context, period *string, from, to *openapi_types.Date, defaultDays int) (PeriodInfo, *PeriodInfo, error) {
	if period == nil || *period == "" {
		if from == nil && to == nil {
			if defaultDays > 0 {
				t := s.today()
				return s.customPeriod(t.AddDate(0, 0, 1-defaultDays), t), nil, nil
			}
			cur := "sprint:current"
			period = &cur
		} else {
			var f, t time.Time
			switch {
			case from != nil && to != nil:
				f, t = from.Time, to.Time
			case from != nil:
				f, t = from.Time, s.today()
			default:
				f, t = to.Time.AddDate(0, 0, -13), to.Time
			}
			if t.Before(f) {
				return PeriodInfo{}, nil, badRequest("from harus sebelum to")
			}
			days := int(t.Sub(f).Hours()/24) + 1
			prev := s.customPeriod(f.AddDate(0, 0, -days), f.AddDate(0, 0, -1))
			return s.customPeriod(f, t), &prev, nil
		}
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
				return PeriodInfo{}, nil, badRequest("period sprint tidak valid: " + *period)
			}
			v, err = s.Sprints.ByNumber(ctx, n)
		}
		if err != nil {
			return PeriodInfo{}, nil, err
		}
		var prev *PeriodInfo
		if pv, err := s.Sprints.ByNumber(ctx, int(v.Number)-1); err == nil {
			p := s.sprintPeriod(pv)
			prev = &p
		}
		return s.sprintPeriod(v), prev, nil
	case "month":
		m, err := time.Parse("2006-01", val)
		if err != nil {
			return PeriodInfo{}, nil, badRequest("period bulan harus month:YYYY-MM")
		}
		prev := s.monthPeriod(m.AddDate(0, -1, 0))
		return s.monthPeriod(m), &prev, nil
	}
	return PeriodInfo{}, nil, badRequest("period harus sprint:<nomor>, sprint:current, atau month:YYYY-MM")
}

// ---------- timeline ----------

func (s *Server) GetTimeline(ctx context.Context, r GetTimelineRequestObject) (GetTimelineResponseObject, error) {
	p, _, err := s.period(ctx, r.Params.Period, r.Params.From, r.Params.To, 14)
	if err != nil {
		return nil, err
	}
	from, to := p.From.Time, p.To.Time
	q := s.q()
	actRows, err := q.ListActivities(ctx, store.ListActivitiesParams{FromDate: &from, ToDate: &to,
		ProjectID: r.Params.ProjectId, PersonID: r.Params.PersonId, Lim: noLimit})
	if err != nil {
		return nil, err
	}
	acts, err := activityOut(ctx, q, actRows)
	if err != nil {
		return nil, err
	}
	prRows, err := q.ListPullRequests(ctx, store.ListPullRequestsParams{FromDate: &from, ToDate: &to,
		ProjectID: r.Params.ProjectId, Lim: noLimit})
	if err != nil {
		return nil, err
	}
	decRows, err := q.ListDecisions(ctx, store.ListDecisionsParams{FromDate: &from, ToDate: &to,
		ProjectID: r.Params.ProjectId, Lim: noLimit})
	if err != nil {
		return nil, err
	}
	decs, err := decisionOut(ctx, q, decRows)
	if err != nil {
		return nil, err
	}

	days := map[time.Time]*TimelineDay{}
	day := func(t time.Time) *TimelineDay {
		d, ok := days[t]
		if !ok {
			d = &TimelineDay{Date: date(t), Activities: []Activity{}, PullRequests: []PullRequest{}, Decisions: []Decision{}}
			days[t] = d
		}
		return d
	}
	for _, a := range acts {
		for _, t := range spanDays(a, from, to) {
			d := day(t)
			if a.SpanEnd.Time.After(a.Date.Time) {
				n := max(1, workdays(a.Date.Time, t))
				a.SpanDay = &n
			}
			d.Activities = append(d.Activities, a)
		}
	}
	for _, pr := range prRows {
		if pid := r.Params.PersonId; pid != nil && (pr.AuthorPersonID == nil || *pr.AuthorPersonID != *pid) {
			continue
		}
		d := day(pr.ReviewDate)
		d.PullRequests = append(d.PullRequests, toPullRequest(pr))
	}
	for _, dc := range decs {
		if pid := r.Params.PersonId; pid != nil && !hasPerson(dc.People, *pid) {
			continue
		}
		d := day(dc.Date.Time)
		d.Decisions = append(d.Decisions, dc)
	}
	out := Timeline{From: p.From, To: p.To, Days: make([]TimelineDay, 0, len(days))}
	for _, d := range days {
		sort.SliceStable(d.Activities, func(i, j int) bool {
			a, b := d.Activities[i].StartTime, d.Activities[j].StartTime
			return a != nil && (b == nil || *a < *b)
		})
		sort.SliceStable(d.PullRequests, func(i, j int) bool {
			return deref(d.PullRequests[i].ProjectName) < deref(d.PullRequests[j].ProjectName)
		})
		out.Days = append(out.Days, *d)
	}
	sort.Slice(out.Days, func(i, j int) bool { return out.Days[i].Date.Time.After(out.Days[j].Date.Time) })
	return GetTimeline200JSONResponse(out), nil
}

// spanDays: hari-hari (di dalam periode) tempat kegiatan multi-hari tampil di timeline — setiap hari kerja dalam
// rentangnya, ditambah hari mulai, hari terakhir, dan hari ber-progres walau jatuh di akhir pekan.
func spanDays(a Activity, from, to time.Time) []time.Time {
	progress := map[time.Time]bool{}
	for _, p := range a.Progress {
		progress[p.Date.Time] = true
	}
	var out []time.Time
	for t := laterOf(a.Date.Time, from); !t.After(a.SpanEnd.Time) && !t.After(to); t = t.AddDate(0, 0, 1) {
		weekend := t.Weekday() == time.Saturday || t.Weekday() == time.Sunday
		if !weekend || t.Equal(a.Date.Time) || t.Equal(a.SpanEnd.Time) || progress[t] {
			out = append(out, t)
		}
	}
	return out
}

func hasPerson(people []PersonRef, id int64) bool {
	for _, p := range people {
		if p.Id == id {
			return true
		}
	}
	return false
}

// ---------- tindak lanjut ----------

func (s *Server) GetFollowUps(ctx context.Context, _ GetFollowUpsRequestObject) (GetFollowUpsResponseObject, error) {
	q := s.q()
	open := true
	rows, err := q.ListActivities(ctx, store.ListActivitiesParams{OpenOnly: &open, Lim: 200})
	if err != nil {
		return nil, err
	}
	todos, err := activityOut(ctx, q, rows)
	if err != nil {
		return nil, err
	}
	// Deadline terdekat dulu, lalu yang tanpa deadline.
	sort.SliceStable(todos, func(i, j int) bool {
		a, b := todos[i].Deadline, todos[j].Deadline
		return a != nil && (b == nil || a.Time.Before(b.Time))
	})
	prs, err := q.ListFollowUpPullRequests(ctx, s.today().AddDate(0, 0, -30))
	if err != nil {
		return nil, err
	}
	return GetFollowUps200JSONResponse{
		OpenTodos: todos,
		WaitingPrs: mapSlice(prs, func(r store.ListFollowUpPullRequestsRow) PullRequest {
			return toPullRequest(store.ListPullRequestsRow(r))
		}),
	}, nil
}

// ---------- pencarian ----------

// searchPatterns memecah kata kunci menjadi pola ILIKE (%kata%), dengan % _ \ di-escape.
// Mengembalikan nil bila kosong (filter tidak dipakai).
func searchPatterns(q *string) []string {
	if q == nil {
		return nil
	}
	esc := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	var out []string
	for _, w := range strings.Fields(*q) {
		out = append(out, "%"+esc.Replace(w)+"%")
	}
	return out
}

func (s *Server) Search(ctx context.Context, r SearchRequestObject) (SearchResponseObject, error) {
	pats := searchPatterns(&r.Params.Q)
	if len(pats) == 0 {
		return nil, badRequest("kata kunci kosong")
	}
	limit := 30
	if r.Params.Limit != nil && *r.Params.Limit > 0 && *r.Params.Limit <= 100 {
		limit = *r.Params.Limit
	}
	rows, err := s.q().Search(ctx, store.SearchParams{Patterns: pats, Lim: int32(limit)})
	if err != nil {
		return nil, err
	}
	return Search200JSONResponse(mapSlice(rows, func(x store.SearchRow) SearchResult {
		return SearchResult{Kind: SearchResultKind(x.Kind), Id: x.ID, Date: date(x.Date), Title: x.Title,
			Subtitle: x.Subtitle, Url: x.Url}
	})), nil
}

// ---------- sampah ----------

func (s *Server) ListTrash(ctx context.Context, _ ListTrashRequestObject) (ListTrashResponseObject, error) {
	rows, err := s.q().ListTrash(ctx)
	if err != nil {
		return nil, err
	}
	return ListTrash200JSONResponse(mapSlice(rows, func(x store.ListTrashRow) TrashItem {
		return TrashItem{Kind: TrashItemKind(x.Kind), Id: x.ID, Date: date(x.Date), Title: x.Title,
			Children: intPtr(x.Children), Icon: x.Icon, DeletedAt: x.DeletedAt, PurgeAt: x.DeletedAt.Add(trash.Retention)}
	})), nil
}

func (s *Server) PurgeTrash(ctx context.Context, r PurgeTrashRequestObject) (PurgeTrashResponseObject, error) {
	err := s.inTx(ctx, func(q *store.Queries) error { return trash.Purge(ctx, q, string(r.Kind), r.Id) })
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, NotFound("item tidak ada di sampah")
	}
	if err != nil {
		return nil, err
	}
	return PurgeTrash204Response{}, nil
}
