package api

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/store"
)

// Kategori yang hasilnya layak disorot di ringkasan (selain keputusan teknis).
var highlightCategories = map[string]bool{"analisa": true, "incident/bug": true, "arsitektur": true, "keputusan teknis": true}

func (s *Server) GetStatsSummary(ctx context.Context, r GetStatsSummaryRequestObject) (GetStatsSummaryResponseObject, error) {
	p, prev, err := s.period(ctx, r.Params.Period, r.Params.From, r.Params.To, 0)
	if err != nil {
		return nil, err
	}
	out, err := s.statsSummary(ctx, p, prev, r.Params.ProjectId)
	if err != nil {
		return nil, err
	}
	return GetStatsSummary200JSONResponse(out), nil
}

// statsSummary menghitung semua angka satu periode. Dipakai dashboard dan (nanti) laporan.
func (s *Server) statsSummary(ctx context.Context, p PeriodInfo, prev *PeriodInfo, projectID *int64) (StatsSummary, error) {
	q := s.q()
	from, to := p.From.Time, p.To.Time
	prs, err := q.ListPullRequests(ctx, store.ListPullRequestsParams{FromDate: &from, ToDate: &to, ProjectID: projectID, Lim: noLimit})
	if err != nil {
		return StatsSummary{}, err
	}
	acts, err := q.ListActivities(ctx, store.ListActivitiesParams{FromDate: &from, ToDate: &to, ProjectID: projectID, Lim: noLimit})
	if err != nil {
		return StatsSummary{}, err
	}
	decs, err := q.ListDecisions(ctx, store.ListDecisionsParams{FromDate: &from, ToDate: &to, ProjectID: projectID, Lim: noLimit})
	if err != nil {
		return StatsSummary{}, err
	}
	projects, err := q.ListProjects(ctx, true)
	if err != nil {
		return StatsSummary{}, err
	}
	categories, err := q.ListCategories(ctx, true)
	if err != nil {
		return StatsSummary{}, err
	}
	people, err := q.ListPeople(ctx, true)
	if err != nil {
		return StatsSummary{}, err
	}

	out := StatsSummary{Period: p, Daily: []DailyStat{}, ByProject: []ProjectStat{}, ByCategory: []CategoryStat{}, ByAuthor: []AuthorStat{}}
	if prev != nil {
		pf, pt := prev.From.Time, prev.To.Time
		n, err := q.CountPullRequests(ctx, store.CountPullRequestsParams{FromDate: &pf, ToDate: &pt, ProjectID: projectID})
		if err != nil {
			return StatsSummary{}, err
		}
		out.Previous = &PreviousStats{Period: *prev, PullRequests: int(n)}
	}

	// --- per hari ---
	daily := map[time.Time]*DailyStat{}
	dayOf := func(t time.Time) *DailyStat {
		d, ok := daily[t]
		if !ok {
			d = &DailyStat{Date: date(t)}
			daily[t] = d
		}
		return d
	}

	// --- per project ---
	projColor := map[int64]*string{}
	for _, pr := range projects {
		projColor[pr.ID] = pr.Color
	}
	byProject := map[int64]*ProjectStat{} // 0 = tanpa project
	projOf := func(id *int64, name *string) *ProjectStat {
		key := int64(0)
		if id != nil {
			key = *id
		}
		ps, ok := byProject[key]
		if !ok {
			ps = &ProjectStat{ProjectId: id, Name: "Tanpa project"}
			if name != nil {
				ps.Name = *name
			}
			if id != nil {
				ps.Color = projColor[*id]
			}
			byProject[key] = ps
		}
		return ps
	}

	// --- PR ---
	personByLogin := map[string]string{}
	for _, pe := range people {
		if pe.GithubLogin != nil {
			personByLogin[strings.ToLower(*pe.GithubLogin)] = pe.Name
		}
	}
	byAuthor := map[string]*AuthorStat{}
	st := &out.PullRequests
	for _, pr := range prs {
		st.Total++
		revised := pr.ReviewRound > 1 || pr.Result == store.ReviewResultChangesRequested
		switch {
		case pr.Result == store.ReviewResultApproved && pr.ReviewRound <= 1:
			st.ApprovedDirect++
		case pr.Result == store.ReviewResultCommented:
			st.CommentedOnly++
		}
		if revised {
			st.NeededRevision++
		}
		if pr.Result == store.ReviewResultChangesRequested && (pr.State == nil || *pr.State == store.PrStateOpen) {
			st.WaitingAuthor++
		}
		st.Comments += int(pr.MyCommentCount)
		st.Commits += int(deref(pr.CommitsCount))
		st.ChangedFiles += int(deref(pr.ChangedFiles))
		st.Additions += int(deref(pr.Additions))
		st.Deletions += int(deref(pr.Deletions))
		dayOf(pr.ReviewDate).PullRequests++
		projOf(pr.ProjectID, pr.ProjectName).PullRequests++
		if pr.AuthorLogin != nil {
			key := strings.ToLower(*pr.AuthorLogin)
			a, ok := byAuthor[key]
			if !ok {
				a = &AuthorStat{Login: *pr.AuthorLogin}
				if n, ok := personByLogin[key]; ok && !strings.EqualFold(n, *pr.AuthorLogin) {
					a.Name = &n
				}
				byAuthor[key] = a
			}
			a.PullRequests++
			if revised {
				a.NeededRevision++
			}
		}
	}

	// --- kegiatan ---
	catColor := map[int64]*string{}
	for _, c := range categories {
		catColor[c.ID] = c.Color
	}
	byCat := map[int64]*CategoryStat{}
	for _, a := range acts {
		out.Activities.Total++
		if a.Status == store.ActivityStatusDone {
			out.Activities.Done++
		} else {
			out.Activities.Open++
		}
		m := int(deref(a.DurationMin))
		out.Activities.Minutes += m
		dayOf(laterOf(a.Date, from)).Activities++ // multi-hari: dihitung sekali, di hari mulai (atau awal periode)
		projOf(a.ProjectID, a.ProjectName).Activities++
		c, ok := byCat[a.CategoryID]
		if !ok {
			c = &CategoryStat{CategoryId: a.CategoryID, Name: a.CategoryName, Color: catColor[a.CategoryID]}
			byCat[a.CategoryID] = c
		}
		c.Activities++
		c.Minutes += m
	}

	// --- keputusan ---
	for _, d := range decs {
		out.Decisions.Total++
		dayOf(d.Date).Decisions++
		projOf(d.ProjectID, d.ProjectName).Decisions++
	}

	// Hari kerja selalu tampil (juga yang kosong); akhir pekan hanya bila ada catatan.
	for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
		if d.Weekday() != time.Saturday && d.Weekday() != time.Sunday {
			dayOf(d)
		}
	}
	for _, d := range daily {
		out.Daily = append(out.Daily, *d)
	}
	sort.Slice(out.Daily, func(i, j int) bool { return out.Daily[i].Date.Time.Before(out.Daily[j].Date.Time) })

	for _, ps := range byProject {
		out.ByProject = append(out.ByProject, *ps)
	}
	sort.Slice(out.ByProject, func(i, j int) bool {
		a, b := out.ByProject[i], out.ByProject[j]
		if a.PullRequests != b.PullRequests {
			return a.PullRequests > b.PullRequests
		}
		if a.Activities+a.Decisions != b.Activities+b.Decisions {
			return a.Activities+a.Decisions > b.Activities+b.Decisions
		}
		return a.Name < b.Name
	})
	for _, ps := range out.ByProject {
		if ps.PullRequests > 0 {
			st.Projects++
		}
	}
	for _, c := range byCat {
		out.ByCategory = append(out.ByCategory, *c)
	}
	sort.Slice(out.ByCategory, func(i, j int) bool {
		a, b := out.ByCategory[i], out.ByCategory[j]
		if a.Activities != b.Activities {
			return a.Activities > b.Activities
		}
		return a.Name < b.Name
	})
	for _, a := range byAuthor {
		out.ByAuthor = append(out.ByAuthor, *a)
	}
	sort.Slice(out.ByAuthor, func(i, j int) bool {
		a, b := out.ByAuthor[i], out.ByAuthor[j]
		if a.PullRequests != b.PullRequests {
			return a.PullRequests > b.PullRequests
		}
		return strings.ToLower(a.Login) < strings.ToLower(b.Login)
	})

	var highlights []string
	for _, d := range decs {
		highlights = append(highlights, d.Title)
	}
	for _, a := range acts {
		if highlightCategories[strings.ToLower(a.CategoryName)] {
			highlights = append(highlights, a.Title)
		}
	}
	out.Narrative.Personal = narrative(out, highlights, true)
	out.Narrative.Management = narrative(out, highlights, false)
	return out, nil
}

// narrative menyusun ringkasan periode dari template. Versi manajemen tanpa rasio langsung approve,
// tanpa rincian author, dan tanpa todo terbuka.
func narrative(sm StatsSummary, highlights []string, personal bool) string {
	p, st := sm.Period, sm.PullRequests
	var b []string

	switch {
	case st.Total == 0:
		b = append(b, fmt.Sprintf("%s: belum ada PR yang direview.", p.Label))
	default:
		s := fmt.Sprintf("**%d PR direview** di %d project", st.Total, st.Projects)
		switch {
		case p.Running:
			s = fmt.Sprintf("%s sedang berjalan: %s sejauh ini", p.Label, s)
		case p.Kind == PeriodInfoKindSprint:
			s = fmt.Sprintf("%s ditutup dengan %s", p.Label, s)
		default:
			s = fmt.Sprintf("%s: %s", p.Label, s)
		}
		if pv := sm.Previous; pv != nil && pv.PullRequests > 0 {
			if p.Running {
				s += fmt.Sprintf(" (%s: %d PR)", pv.Period.Label, pv.PullRequests)
			} else {
				diff := float64(st.Total-pv.PullRequests) / float64(pv.PullRequests) * 100
				switch pct := int(math.Round(math.Abs(diff))); {
				case pct == 0:
					s += fmt.Sprintf(", sama dengan %s", pv.Period.Label)
				case diff > 0:
					s += fmt.Sprintf(", naik %d%% dari %s (%d)", pct, pv.Period.Label, pv.PullRequests)
				default:
					s += fmt.Sprintf(", turun %d%% dari %s (%d)", pct, pv.Period.Label, pv.PullRequests)
				}
			}
		}
		b = append(b, s+".")

		var top []string
		for _, ps := range sm.ByProject {
			if ps.PullRequests == 0 || len(top) == 2 {
				break
			}
			if len(top) == 0 {
				top = append(top, fmt.Sprintf("**%s (%d PR)**", ps.Name, ps.PullRequests))
			} else {
				top = append(top, fmt.Sprintf("**%s (%d)**", ps.Name, ps.PullRequests))
			}
		}
		if st.Projects > 1 {
			b = append(b, "Fokus terbesar di "+strings.Join(top, " dan ")+".")
		}

		switch {
		case st.NeededRevision == 0:
			b = append(b, "Semua PR disetujui tanpa revisi.")
		case st.WaitingAuthor == 0:
			b = append(b, fmt.Sprintf("%d PR butuh revisi, semuanya sudah approve.", st.NeededRevision))
		default:
			b = append(b, fmt.Sprintf("%d PR butuh revisi; %d masih menunggu perbaikan author.", st.NeededRevision, st.WaitingAuthor))
		}
		if personal {
			pct := int(math.Round(float64(st.ApprovedDirect) / float64(st.Total) * 100))
			b = append(b, fmt.Sprintf("Langsung approve %d dari %d PR (%d%%).", st.ApprovedDirect, st.Total, pct))
			if a := topReviser(sm.ByAuthor); a != nil {
				name := a.Login
				if a.Name != nil {
					name = *a.Name
				}
				b = append(b, fmt.Sprintf("Revisi terbanyak pada PR %s (%d dari %d).", name, a.NeededRevision, a.PullRequests))
			}
		}
	}

	if len(sm.ByCategory) > 0 {
		var parts []string
		for _, c := range sm.ByCategory {
			parts = append(parts, fmt.Sprintf("%d %s", c.Activities, c.Name))
		}
		s := "Di luar review: " + joinID(parts)
		if sm.Decisions.Total > 0 {
			s += fmt.Sprintf(", serta **%d keputusan teknis**", sm.Decisions.Total)
		}
		b = append(b, s+".")
	} else if sm.Decisions.Total > 0 {
		b = append(b, fmt.Sprintf("Di luar review: **%d keputusan teknis**.", sm.Decisions.Total))
	}
	if len(highlights) > 0 {
		if len(highlights) > 3 {
			highlights = highlights[:3]
		}
		b = append(b, "Sorotan: "+strings.Join(highlights, "; ")+".")
	}
	if personal && sm.Activities.Open > 0 {
		b = append(b, fmt.Sprintf("%d todo masih terbuka.", sm.Activities.Open))
	}
	return strings.Join(b, " ")
}

// topReviser: author dengan PR perlu revisi terbanyak (minimal 2), untuk laporan pribadi.
func topReviser(authors []AuthorStat) *AuthorStat {
	var best *AuthorStat
	for i := range authors {
		a := &authors[i]
		if a.NeededRevision >= 2 && (best == nil || a.NeededRevision > best.NeededRevision) {
			best = a
		}
	}
	return best
}

// joinID: "a", "a dan b", "a, b, dan c".
func joinID(parts []string) string {
	switch len(parts) {
	case 0:
		return ""
	case 1:
		return parts[0]
	case 2:
		return parts[0] + " dan " + parts[1]
	}
	return strings.Join(parts[:len(parts)-1], ", ") + ", dan " + parts[len(parts)-1]
}

func laterOf(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}
