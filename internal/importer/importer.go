// Package importer memindahkan data dari tracker Excel lama (work_logs_adi.xlsx) ke database.
package importer

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/xuri/excelize/v2"
)

type Result struct {
	Projects, Activities, PullRequests, People, Repos int
	SkippedPRReviewRows                               int
	Mismatches                                        []string
}

type activityRow struct {
	date               time.Time
	project, category  string
	title, link, notes string
	minutes            *int32
	status             store.ActivityStatus
	priority           *store.PriorityLevel
	deadline           *time.Time
}

type prRow struct {
	date                    time.Time
	project, title, author  string
	url, repo, notes        string
	number, round, comments int32
	minutes                 *int32
	result                  store.ReviewResult
}

var prURL = regexp.MustCompile(`github\.com/([^/]+/[^/]+)/pull/(\d+)`)

// Run membaca file dan menulis ke database dalam satu transaksi. dryRun=true membatalkan transaksi di akhir.
func Run(ctx context.Context, pool *pgxpool.Pool, path string, loc *time.Location, dryRun, force bool) (Result, error) {
	var res Result
	f, err := excelize.OpenFile(path)
	if err != nil {
		return res, err
	}
	defer f.Close()

	projects, err := readColumn(f, "Master", "A", 2, 60)
	if err != nil {
		return res, err
	}
	acts, skipped, err := readLog(f)
	if err != nil {
		return res, err
	}
	res.SkippedPRReviewRows = skipped
	prs, err := readDetailPR(f)
	if err != nil {
		return res, err
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return res, err
	}
	defer tx.Rollback(ctx)
	q := store.New(tx)

	counts, err := q.CountRecords(ctx)
	if err != nil {
		return res, err
	}
	if (counts.Activities > 0 || counts.PullRequests > 0) && !force {
		return res, errors.New("database sudah berisi data; pakai --force bila memang ingin impor ulang (data lama tidak dihapus)")
	}

	projectIDs := map[string]int64{}
	ensureProject := func(name string) (*int64, error) {
		name = strings.TrimSpace(name)
		if name == "" {
			return nil, nil
		}
		key := strings.ToLower(name)
		if id, ok := projectIDs[key]; ok {
			return &id, nil
		}
		p, err := q.GetProjectByName(ctx, name)
		if errors.Is(err, pgx.ErrNoRows) {
			p, err = q.CreateProject(ctx, store.CreateProjectParams{Name: name})
			res.Projects++
		}
		if err != nil {
			return nil, err
		}
		projectIDs[key] = p.ID
		return &p.ID, nil
	}
	categoryIDs := map[string]int64{}
	ensureCategory := func(name string) (int64, error) {
		key := strings.ToLower(strings.TrimSpace(name))
		if id, ok := categoryIDs[key]; ok {
			return id, nil
		}
		c, err := q.GetCategoryByName(ctx, name)
		if errors.Is(err, pgx.ErrNoRows) {
			c, err = q.CreateCategory(ctx, store.CreateCategoryParams{Name: strings.TrimSpace(name)})
		}
		if err != nil {
			return 0, err
		}
		categoryIDs[key] = c.ID
		return c.ID, nil
	}

	for _, name := range projects {
		if _, err := ensureProject(name); err != nil {
			return res, err
		}
	}

	for _, a := range acts {
		pid, err := ensureProject(a.project)
		if err != nil {
			return res, err
		}
		cid, err := ensureCategory(a.category)
		if err != nil {
			return res, err
		}
		var completed *time.Time
		if a.status == store.ActivityStatusDone {
			t := time.Date(a.date.Year(), a.date.Month(), a.date.Day(), 17, 0, 0, 0, loc)
			completed = &t
		}
		row, err := q.CreateActivity(ctx, store.CreateActivityParams{
			Date: a.date, DurationMin: a.minutes, ProjectID: pid, CategoryID: cid, Title: a.title,
			Notes: strPtr(a.notes), Status: a.status, Priority: a.priority, Deadline: a.deadline,
			CompletedAt: completed, Tags: []string{}, Source: store.EntrySourceImport,
		})
		if err != nil {
			return res, fmt.Errorf("kegiatan %q: %w", a.title, err)
		}
		if a.link != "" {
			label := "ClickUp"
			if !strings.Contains(a.link, "clickup") {
				label = ""
			}
			if _, err := q.CreateLink(ctx, store.CreateLinkParams{EntityType: store.LinkEntityActivity, EntityID: row.ID, Url: a.link, Label: strPtr(label)}); err != nil {
				return res, err
			}
		}
		res.Activities++
	}

	repoMapped := map[string]bool{}
	repos, err := q.ListProjectRepos(ctx)
	if err != nil {
		return res, err
	}
	for _, r := range repos {
		repoMapped[r.Pattern] = true
	}
	people := map[string]int64{}
	for _, p := range prs {
		pid, err := ensureProject(p.project)
		if err != nil {
			return res, err
		}
		if !repoMapped[p.repo] && pid != nil {
			if _, err := q.AddProjectRepo(ctx, store.AddProjectRepoParams{ProjectID: *pid, Pattern: p.repo}); err != nil {
				return res, err
			}
			repoMapped[p.repo] = true
			res.Repos++
		}
		var personID *int64
		if p.author != "" {
			id, ok := people[strings.ToLower(p.author)]
			if !ok {
				per, err := q.EnsurePersonByLogin(ctx, p.author)
				if err != nil {
					return res, err
				}
				id = per.ID
				people[strings.ToLower(p.author)] = id
			}
			personID = &id
		}
		_, err = q.InsertImportedPullRequest(ctx, store.InsertImportedPullRequestParams{
			Repo: p.repo, Number: p.number, Url: p.url, Title: p.title, AuthorLogin: strPtr(p.author),
			AuthorPersonID: personID, ProjectID: pid, ReviewDate: p.date, Result: p.result,
			ReviewRound: p.round, MyCommentCount: p.comments, ReviewMinutes: p.minutes, Notes: strPtr(p.notes),
		})
		if errors.Is(err, pgx.ErrNoRows) { // sudah ada (ON CONFLICT DO NOTHING)
			continue
		}
		if err != nil {
			return res, fmt.Errorf("PR %s: %w", p.url, err)
		}
		res.PullRequests++
	}
	res.People = len(people)

	// Cocok-silang jumlah per hari antara Excel dan database.
	if !force {
		want := map[string]int{}
		for _, a := range acts {
			want["kegiatan "+a.date.Format("2006-01-02")]++
		}
		for _, p := range prs {
			want["PR "+p.date.Format("2006-01-02")]++
		}
		got := map[string]int{}
		rows, err := tx.Query(ctx, `SELECT 'kegiatan ' || date::text, count(*) FROM activities WHERE deleted_at IS NULL GROUP BY 1
			UNION ALL SELECT 'PR ' || review_date::text, count(*) FROM pull_requests GROUP BY 1`)
		if err != nil {
			return res, err
		}
		for rows.Next() {
			var k string
			var n int
			if err := rows.Scan(&k, &n); err != nil {
				return res, err
			}
			got[k] = n
		}
		if err := rows.Err(); err != nil {
			return res, err
		}
		for k, n := range want {
			if got[k] != n {
				res.Mismatches = append(res.Mismatches, fmt.Sprintf("%s: Excel %d, DB %d", k, n, got[k]))
			}
		}
		for k, n := range got {
			if _, ok := want[k]; !ok {
				res.Mismatches = append(res.Mismatches, fmt.Sprintf("%s: Excel 0, DB %d", k, n))
			}
		}
	}

	if dryRun {
		return res, nil
	}
	return res, tx.Commit(ctx)
}

func readLog(f *excelize.File) ([]activityRow, int, error) {
	var out []activityRow
	skipped := 0
	for r := 2; r <= 500; r++ {
		cell := func(col string) string { return raw(f, "Log", col, r) }
		d, ok := excelDate(cell("A"))
		if !ok {
			continue
		}
		cat := strings.TrimSpace(cell("C"))
		if strings.EqualFold(cat, "PR Review") {
			skipped++ // diturunkan dari data PR, tidak disimpan sebagai kegiatan
			continue
		}
		title := strings.TrimSpace(cell("D"))
		if title == "" {
			return nil, 0, fmt.Errorf("Log baris %d: kegiatan kosong", r)
		}
		a := activityRow{date: d, project: cell("B"), category: cat, title: title, notes: strings.TrimSpace(cell("J")),
			status: mapStatus(cell("F"))}
		if cat == "" {
			a.category = "Lainnya"
		}
		if n, err := strconv.ParseFloat(cell("E"), 64); err == nil && n > 0 {
			v := int32(n)
			a.minutes = &v
		}
		if p := mapPriority(cell("G")); p != nil && a.status != store.ActivityStatusDone {
			a.priority = p
		}
		if dl, ok := excelDate(cell("H")); ok && a.status != store.ActivityStatusDone {
			a.deadline = &dl
		}
		if l := strings.TrimSpace(cell("I")); strings.HasPrefix(l, "http") {
			a.link = l
		}
		out = append(out, a)
	}
	return out, skipped, nil
}

func readDetailPR(f *excelize.File) ([]prRow, error) {
	var out []prRow
	for r := 5; r <= 504; r++ {
		cell := func(col string) string { return raw(f, "Detail PR", col, r) }
		d, ok := excelDate(cell("A"))
		if !ok {
			continue
		}
		url := strings.TrimSpace(cell("E"))
		m := prURL.FindStringSubmatch(url)
		if m == nil {
			return nil, fmt.Errorf("Detail PR baris %d: link PR tidak dikenali: %q", r, url)
		}
		num, _ := strconv.Atoi(m[2])
		p := prRow{date: d, project: cell("B"), title: strings.TrimSpace(cell("C")), author: strings.TrimSpace(cell("D")),
			url: url, repo: m[1], number: int32(num), result: mapResult(cell("F")), round: 1}
		if n, err := strconv.Atoi(cell("G")); err == nil && n > 0 {
			p.round = int32(n)
		}
		if n, err := strconv.Atoi(cell("H")); err == nil {
			p.comments = int32(n)
		}
		if n, err := strconv.ParseFloat(cell("I"), 64); err == nil && n > 0 {
			v := int32(n)
			p.minutes = &v
		}
		// "Belum Approve" adalah catatan status lama yang sudah basi; status sebenarnya ada di kolom Hasil.
		if notes := strings.TrimSpace(cell("J")); notes != "" && !strings.EqualFold(notes, "Belum Approve") {
			p.notes = notes
		}
		out = append(out, p)
	}
	return out, nil
}

func readColumn(f *excelize.File, sheet, col string, from, to int) ([]string, error) {
	var out []string
	for r := from; r <= to; r++ {
		if v := strings.TrimSpace(raw(f, sheet, col, r)); v != "" {
			out = append(out, v)
		}
	}
	return out, nil
}

// raw membaca nilai mentah sel (angka seri untuk tanggal, hasil cache untuk rumus).
func raw(f *excelize.File, sheet, col string, row int) string {
	v, _ := f.GetCellValue(sheet, fmt.Sprintf("%s%d", col, row), excelize.Options{RawCellValue: true})
	return v
}

func excelDate(v string) (time.Time, bool) {
	n, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
	if err != nil || n < 30000 {
		return time.Time{}, false
	}
	t, err := excelize.ExcelDateToTime(n, false)
	if err != nil {
		return time.Time{}, false
	}
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), true
}

func mapStatus(v string) store.ActivityStatus {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "todo":
		return store.ActivityStatusTodo
	case "in progress":
		return store.ActivityStatusInProgress
	case "blocked":
		return store.ActivityStatusBlocked
	}
	return store.ActivityStatusDone
}

func mapPriority(v string) *store.PriorityLevel {
	var p store.PriorityLevel
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "rendah":
		p = store.PriorityLevelRendah
	case "sedang":
		p = store.PriorityLevelSedang
	case "tinggi":
		p = store.PriorityLevelTinggi
	default:
		return nil
	}
	return &p
}

func mapResult(v string) store.ReviewResult {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "approved":
		return store.ReviewResultApproved
	case "request changes":
		return store.ReviewResultChangesRequested
	}
	return store.ReviewResultCommented
}

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
