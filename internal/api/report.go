package api

import (
	"bytes"
	"context"
	"embed"
	"encoding/base64"
	"fmt"
	htmltpl "html/template"
	"math"
	"regexp"
	"slices"
	"strings"
	texttpl "text/template"
	"time"

	"github.com/adi-santoso/runut/internal/config"
	"github.com/adi-santoso/runut/internal/store"
	"github.com/adi-santoso/runut/web"
)

//go:embed reporttpl/*
var reportFS embed.FS

var hariPendek = [...]string{"Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"}
var hariPanjang = [...]string{"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"}

// reportDoc adalah isi laporan yang sudah dihitung; semua format (md, html, slides, xlsx) membaca dari sini.
type reportDoc struct {
	Personal   bool
	Audience   string // "pribadi" | "manajemen"
	Title      string // "Laporan Sprint 13"
	Range      string // "Sen, 2 Nov – Jum, 13 Nov 2026"
	Meta       string // "10 hari kerja · versi pribadi · project Wawawa"
	Generated  string
	Version    string
	S          StatsSummary
	Narrative  string // dengan penanda **tebal**
	Numbers    []reportNumber
	Projects   []ProjectStat // yang punya catatan
	Decisions  []Decision
	Highlights []Activity // kegiatan kategori analisa/insiden/arsitektur/keputusan
	Days       []reportDay
	PRs        []PullRequest // hanya versi pribadi
	Authors    []AuthorStat  // hanya versi pribadi
	Chart      reportChart
	FileBase   string
}

type reportNumber struct{ Label, Value, Note string }

type reportDay struct {
	Label      string
	Activities []Activity
}

type reportChart struct {
	Bars  []reportBar
	Max   int
	Ticks []int
}

type reportBar struct {
	Label, Day   string
	PRs, Other   int
	PRPct, OtPct float64 // tinggi dalam persen dari Max
}

const reportURLBase = "http://localhost:7777"

// isInternalLink mengenali path aplikasi yang aman dibuka di origin Runut.
// Backslash ditolak karena browser menormalkannya seperti slash pada URL HTTP,
// sehingga path seperti /\\example.test dapat berubah menjadi URL eksternal.
func isInternalLink(raw string) bool {
	return strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//") && !strings.ContainsAny(raw, "\\\t\r\n")
}

func reportDocWithAbsoluteInternalLinks(doc reportDoc) reportDoc {
	convert := func(links []Link) []Link {
		links = slices.Clone(links)
		for i := range links {
			if isInternalLink(links[i].Url) {
				links[i].Url = reportURLBase + links[i].Url
			}
		}
		return links
	}
	doc.Decisions = slices.Clone(doc.Decisions)
	for i := range doc.Decisions {
		doc.Decisions[i].Links = convert(doc.Decisions[i].Links)
	}
	doc.Highlights = slices.Clone(doc.Highlights)
	for i := range doc.Highlights {
		doc.Highlights[i].Links = convert(doc.Highlights[i].Links)
	}
	doc.Days = slices.Clone(doc.Days)
	for i := range doc.Days {
		doc.Days[i].Activities = slices.Clone(doc.Days[i].Activities)
		for j := range doc.Days[i].Activities {
			doc.Days[i].Activities[j].Links = convert(doc.Days[i].Activities[j].Links)
		}
	}
	return doc
}

func (s *Server) GetReport(ctx context.Context, r GetReportRequestObject) (GetReportResponseObject, error) {
	p, prev, err := s.period(ctx, r.Params.Period, r.Params.From, r.Params.To, 0)
	if err != nil {
		return nil, err
	}
	personal := r.Params.Audience == nil || *r.Params.Audience == Personal
	doc, err := s.buildReport(ctx, p, prev, r.Params.ProjectId, personal)
	if err != nil {
		return nil, err
	}
	var disp *string
	name := doc.FileBase
	setDisp := func(ext string) {
		kind := "inline"
		if r.Params.Download != nil && *r.Params.Download {
			kind = "attachment"
		}
		v := fmt.Sprintf(`%s; filename="%s.%s"`, kind, name, ext)
		disp = &v
	}
	switch r.Format {
	case Md:
		b, err := renderMarkdown(doc)
		if err != nil {
			return nil, err
		}
		setDisp("md")
		return GetReport200TextmarkdownCharsetUtf8Response{Body: bytes.NewReader(b), ContentLength: int64(len(b)),
			Headers: GetReport200ResponseHeaders{ContentDisposition: disp}}, nil
	case Html, Slides:
		tpl := "print.html"
		if r.Format == Slides {
			tpl = "slides.html"
			name += "-presentasi"
		}
		b, err := renderHTML(tpl, doc)
		if err != nil {
			return nil, err
		}
		setDisp("html")
		return GetReport200TexthtmlCharsetUtf8Response{Body: bytes.NewReader(b), ContentLength: int64(len(b)),
			Headers: GetReport200ResponseHeaders{ContentDisposition: disp}}, nil
	case Xlsx:
		b, err := renderXLSX(doc)
		if err != nil {
			return nil, err
		}
		kind := "attachment"
		v := fmt.Sprintf(`%s; filename="%s.xlsx"`, kind, name)
		return GetReport200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{
			Body: bytes.NewReader(b), ContentLength: int64(len(b)), Headers: GetReport200ResponseHeaders{ContentDisposition: &v}}, nil
	}
	return nil, badRequest("format harus md, html, slides, atau xlsx")
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

func (s *Server) buildReport(ctx context.Context, p PeriodInfo, prev *PeriodInfo, projectID *int64, personal bool) (reportDoc, error) {
	sm, err := s.statsSummary(ctx, p, prev, projectID)
	if err != nil {
		return reportDoc{}, err
	}
	q := s.q()
	from, to := p.From.Time, p.To.Time
	actRows, err := q.ListActivities(ctx, store.ListActivitiesParams{FromDate: &from, ToDate: &to, ProjectID: projectID, Lim: noLimit})
	if err != nil {
		return reportDoc{}, err
	}
	acts, err := activityOut(ctx, q, actRows)
	if err != nil {
		return reportDoc{}, err
	}
	decRows, err := q.ListDecisions(ctx, store.ListDecisionsParams{FromDate: &from, ToDate: &to, ProjectID: projectID, Lim: noLimit})
	if err != nil {
		return reportDoc{}, err
	}
	decs, err := decisionOut(ctx, q, decRows)
	if err != nil {
		return reportDoc{}, err
	}
	slices.Reverse(decs)

	doc := reportDoc{
		Personal: personal, Audience: "manajemen", S: sm, Decisions: decs, Version: config.Version,
		Title:     "Laporan " + p.Label,
		Generated: hariTanggal(time.Now().In(s.Loc)) + time.Now().In(s.Loc).Format(" 15:04"),
	}
	if personal {
		doc.Audience = "pribadi"
		doc.Narrative = sm.Narrative.Personal
	} else {
		doc.Narrative = sm.Narrative.Management
	}
	end := p.To.Time
	if p.Sprint != nil {
		end = p.Sprint.EndDate.Time
	}
	doc.Range = hariTanggalPendek(p.From.Time) + " – " + hariTanggal(end)
	meta := []string{fmt.Sprintf("%d hari kerja", p.Workdays), "versi " + doc.Audience}
	if p.Running {
		meta = append(meta, "periode masih berjalan")
	}
	if projectID != nil {
		for _, ps := range sm.ByProject {
			if ps.ProjectId != nil && *ps.ProjectId == *projectID {
				meta = append(meta, "project "+ps.Name)
			}
		}
	}
	doc.Meta = strings.Join(meta, " · ")
	doc.FileBase = strings.Trim(slugRe.ReplaceAllString(strings.ToLower(doc.Title+" "+doc.Audience), "-"), "-")

	// Angka utama
	pr := sm.PullRequests
	prNote := fmt.Sprintf("%d project", pr.Projects)
	if sm.Previous != nil && sm.Previous.PullRequests > 0 {
		prNote = fmt.Sprintf("%s: %d · %s", sm.Previous.Period.Label, sm.Previous.PullRequests, prNote)
		if !p.Running && sm.Previous.PullRequests > 0 {
			d := int(math.Round(float64(pr.Total-sm.Previous.PullRequests) / float64(sm.Previous.PullRequests) * 100))
			prNote = fmt.Sprintf("%+d%% vs %s", d, prNote)
		}
	}
	doc.Numbers = append(doc.Numbers, reportNumber{"PR direview", num(pr.Total), prNote})
	if personal && pr.Total > 0 {
		doc.Numbers = append(doc.Numbers, reportNumber{"Langsung approve", fmt.Sprintf("%d%%", int(math.Round(float64(pr.ApprovedDirect)/float64(pr.Total)*100))),
			fmt.Sprintf("%d dari %d PR", pr.ApprovedDirect, pr.Total)})
	}
	revNote := "semua sudah approve"
	if pr.WaitingAuthor > 0 {
		revNote = fmt.Sprintf("%d menunggu perbaikan author", pr.WaitingAuthor)
	}
	doc.Numbers = append(doc.Numbers,
		reportNumber{"Perlu revisi", num(pr.NeededRevision), revNote},
		reportNumber{"Keputusan teknis", num(sm.Decisions.Total), ""},
		reportNumber{"Kegiatan lain", num(sm.Activities.Total), minutesLabel(sm.Activities.Minutes)},
	)
	if personal {
		doc.Numbers = append(doc.Numbers,
			reportNumber{"Komentar review", num(pr.Comments), ""},
			reportNumber{"Commit di PR", num(pr.Commits), fmt.Sprintf("%s file berubah", num(pr.ChangedFiles))},
			reportNumber{"Baris ditambah", "+" + num(pr.Additions), "−" + num(pr.Deletions) + " baris dihapus"},
		)
	}

	for _, ps := range sm.ByProject {
		if ps.PullRequests+ps.Activities+ps.Decisions > 0 {
			doc.Projects = append(doc.Projects, ps)
		}
	}

	// Kegiatan per hari (urut tanggal naik) + sorotan
	slices.SortStableFunc(acts, func(a, b Activity) int { return laterOf(a.Date.Time, from).Compare(laterOf(b.Date.Time, from)) })
	for _, a := range acts {
		if highlightCategories[strings.ToLower(a.CategoryName)] {
			doc.Highlights = append(doc.Highlights, a)
		}
		label := hariTanggal(laterOf(a.Date.Time, from)) // kegiatan yang mulai sebelum periode ditaruh di hari pertama
		if n := len(doc.Days); n == 0 || doc.Days[n-1].Label != label {
			doc.Days = append(doc.Days, reportDay{Label: label})
		}
		doc.Days[len(doc.Days)-1].Activities = append(doc.Days[len(doc.Days)-1].Activities, a)
	}

	if personal {
		rows, err := q.ListPullRequests(ctx, store.ListPullRequestsParams{FromDate: &from, ToDate: &to, ProjectID: projectID, Lim: noLimit})
		if err != nil {
			return reportDoc{}, err
		}
		slices.Reverse(rows)
		doc.PRs = mapSlice(rows, toPullRequest)
		doc.Authors = sm.ByAuthor
	}

	// Grafik per hari untuk presentasi
	mx := 5
	for _, d := range sm.Daily {
		mx = max(mx, d.PullRequests+d.Activities+d.Decisions)
	}
	mx = int(math.Ceil(float64(mx)/5) * 5)
	doc.Chart = reportChart{Max: mx, Ticks: []int{mx, mx * 2 / 3, mx / 3, 0}}
	for _, d := range sm.Daily {
		o := d.Activities + d.Decisions
		doc.Chart.Bars = append(doc.Chart.Bars, reportBar{
			Label: hariPendek[d.Date.Time.Weekday()], Day: fmt.Sprint(d.Date.Time.Day()), PRs: d.PullRequests, Other: o,
			PRPct: float64(d.PullRequests) / float64(mx) * 100, OtPct: float64(o) / float64(mx) * 100,
		})
	}
	return doc, nil
}

// ---------- format ----------

func hariTanggal(t time.Time) string {
	return fmt.Sprintf("%s, %d %s %d", hariPendek[t.Weekday()], t.Day(), bulanPendek[t.Month()], t.Year())
}

func hariTanggalPendek(t time.Time) string {
	return fmt.Sprintf("%s, %d %s", hariPendek[t.Weekday()], t.Day(), bulanPendek[t.Month()])
}

// num: 12345 → "12.345"
func num(n int) string {
	s := fmt.Sprint(n)
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimPrefix(s, "-")
	var b strings.Builder
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	if neg {
		return "-" + b.String()
	}
	return b.String()
}

func minutesLabel(m int) string {
	switch {
	case m == 0:
		return ""
	case m < 60:
		return fmt.Sprintf("%dm tercatat", m)
	case m%60 == 0:
		return fmt.Sprintf("%dj tercatat", m/60)
	}
	return fmt.Sprintf("%dj %dm tercatat", m/60, m%60)
}

var resultText = map[ReviewResult]string{"approved": "Approved", "changes_requested": "Request changes", "commented": "Komentar"}
var statusText = map[ActivityStatus]string{"todo": "Todo", "in_progress": "Sedang dikerjakan", "blocked": "Terhambat", "done": "Selesai"}
var decisionText = map[DecisionStatus]string{"proposed": "Diusulkan", "accepted": "Diterima", "superseded": "Digantikan"}

var funcs = map[string]any{
	"runutIcon": func() htmltpl.URL {
		return htmltpl.URL("data:image/png;base64," + base64.StdEncoding.EncodeToString(web.Icon))
	},
	"num":     num,
	"mins":    func(p *int) string { return strings.TrimSuffix(minutesLabel(deref(p)), " tercatat") },
	"result":  func(r ReviewResult) string { return resultText[r] },
	"status":  func(s ActivityStatus) string { return statusText[s] },
	"dstatus": func(s DecisionStatus) string { return decisionText[s] },
	"day":     func(t time.Time) string { return hariTanggalPendek(t) },
	"str":     func(p *string) string { return deref(p) },
	"repo":    func(r string) string { return r[strings.Index(r, "/")+1:] },
	"plain":   func(s string) string { return strings.ReplaceAll(s, "**", "") },
	"cell":    func(s string) string { return strings.NewReplacer("|", `\|`, "\n", " ").Replace(s) },
	"oneline": func(p *string) string { return strings.Join(strings.Fields(deref(p)), " ") },
	"add":     func(a, b int) int { return a + b },
	"add2":    func(a, b float64) float64 { return a + b },
	"people":  func(ps []PersonRef) string { return joinNames(ps) },
	"hasMore": func(n, limit int) bool { return n > limit },
	"pctOf":   func(a, b int) float64 { return float64(a) / math.Max(1, float64(b)) * 100 },
	"firstN":  func(n int, v []ProjectStat) []ProjectStat { return v[:min(n, len(v))] },
	"maxPR": func(v []ProjectStat) int {
		m := 1
		for _, p := range v {
			m = max(m, p.PullRequests)
		}
		return m
	},
	"html": func(s string) htmltpl.HTML { return boldHTML(s) },
	"nl": func(p *string) htmltpl.HTML {
		return htmltpl.HTML(strings.ReplaceAll(htmltpl.HTMLEscapeString(deref(p)), "\n", "<br>"))
	},
	"slideNum": func(i int) int { return i + 1 },
	"span":     spanLabel,
}

func joinNames(ps []PersonRef) string {
	n := make([]string, len(ps))
	for i, p := range ps {
		n[i] = p.Name
	}
	return strings.Join(n, ", ")
}

// boldHTML meng-escape teks lalu mengubah **x** menjadi <b>x</b>.
func boldHTML(s string) htmltpl.HTML {
	parts := strings.Split(s, "**")
	var b strings.Builder
	for i, p := range parts {
		e := htmltpl.HTMLEscapeString(p)
		if i%2 == 1 {
			b.WriteString("<b>" + e + "</b>")
		} else {
			b.WriteString(e)
		}
	}
	return htmltpl.HTML(b.String())
}

func renderMarkdown(doc reportDoc) ([]byte, error) {
	doc = reportDocWithAbsoluteInternalLinks(doc)
	t, err := texttpl.New("report.md").Funcs(funcs).ParseFS(reportFS, "reporttpl/report.md")
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	if err := t.Execute(&buf, doc); err != nil {
		return nil, err
	}
	// Rapikan baris kosong berlebih dari template.
	out := regexp.MustCompile(`\n{3,}`).ReplaceAll(buf.Bytes(), []byte("\n\n"))
	return out, nil
}

func renderHTML(name string, doc reportDoc) ([]byte, error) {
	doc = reportDocWithAbsoluteInternalLinks(doc)
	t, err := htmltpl.New(name).Funcs(funcs).ParseFS(reportFS, "reporttpl/"+name, "reporttpl/style.css")
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	if err := t.Execute(&buf, doc); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// spanLabel: keterangan rentang kegiatan multi-hari, mis. "3 hari (24–26 Nov)" atau "berjalan 3 hari (sejak 24 Nov)".
func spanLabel(a Activity) string {
	from, to := a.Date.Time, a.SpanEnd.Time
	if !to.After(from) {
		return ""
	}
	if a.Status != Done {
		return fmt.Sprintf("berjalan %d hari (sejak %d %s)", a.SpanDays, from.Day(), bulanPendek[from.Month()])
	}
	r := fmt.Sprintf("%d–%d %s", from.Day(), to.Day(), bulanPendek[to.Month()])
	if from.Month() != to.Month() {
		r = fmt.Sprintf("%d %s – %d %s", from.Day(), bulanPendek[from.Month()], to.Day(), bulanPendek[to.Month()])
	}
	return fmt.Sprintf("%d hari (%s)", a.SpanDays, r)
}
