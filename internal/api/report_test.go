package api

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"
)

func sampleDoc(personal bool) reportDoc {
	d := time.Date(2026, 11, 12, 0, 0, 0, 0, time.UTC)
	proj, title := "Wawawa", "Analisa <server> & OOM"
	ctxt := "Server dev mati\nkarena OOM"
	mins := 90
	act := Activity{Id: 1, Date: date(d), Title: title, CategoryName: "Incident/Bug", ProjectName: &proj, DurationMin: &mins,
		Status: "todo", Links: []Link{{Url: "https://x.test/a|b"}, {Url: "/catatan/42", Label: ptr("Catatan")}}, People: []PersonRef{{Id: 9, Name: "Anas"}}}
	doc := reportDoc{
		Personal: personal, Audience: "manajemen", Title: "Laporan Sprint 13", Range: "Sen, 2 Nov – Jum, 13 Nov 2026",
		Meta: "10 hari kerja", Narrative: "Sprint 13 ditutup dengan **74 PR direview**.", FileBase: "laporan-sprint-13",
		Numbers:    []reportNumber{{"PR direview", "74", "+35%"}},
		Projects:   []ProjectStat{{Name: "Wawawa | web", PullRequests: 3, Activities: 1}},
		Decisions:  []Decision{{Id: 1, Date: date(d), Title: "Batasi memori", Context: &ctxt, Status: "accepted", Links: []Link{{Url: "/catatan/decision", Label: ptr("Catatan terkait")}}}},
		Highlights: []Activity{act},
		Days:       []reportDay{{Label: "Kam, 12 Nov 2026", Activities: []Activity{act}}},
		Chart:      reportChart{Max: 5, Ticks: []int{5, 3, 1, 0}, Bars: []reportBar{{Label: "Kam", Day: "12", PRs: 3, Other: 1, PRPct: 60, OtPct: 20}}},
	}
	doc.S.ByProject = doc.Projects
	doc.S.ByCategory = []CategoryStat{{Name: "Incident/Bug", Activities: 1, Minutes: 90}}
	doc.S.Daily = []DailyStat{{Date: date(d), PullRequests: 3, Activities: 1}}
	if personal {
		doc.Audience = "pribadi"
		author := "budi"
		doc.PRs = []PullRequest{{Id: 1, Repo: "konnco/wawawa", Number: 85, Url: "https://github.com/konnco/wawawa/pull/85",
			Title: "fix | pipe", ReviewDate: date(d), Result: "changes_requested", ReviewRound: 2, ProjectName: &proj, AuthorLogin: &author}}
		doc.Authors = []AuthorStat{{Login: "budi", PullRequests: 1, NeededRevision: 1}}
	}
	return doc
}

func TestReportFormats(t *testing.T) {
	for _, personal := range []bool{true, false} {
		doc := sampleDoc(personal)
		md, err := renderMarkdown(doc)
		if err != nil {
			t.Fatal(err)
		}
		m := string(md)
		if personal && (!strings.Contains(m, "http://localhost:7777/catatan/42") || !strings.Contains(m, "https://x.test/a|b")) {
			t.Errorf("Markdown harus mengabsolutkan link internal dan mempertahankan link eksternal")
		}
		if !strings.Contains(m, "http://localhost:7777/catatan/decision") {
			t.Errorf("Markdown harus mengabsolutkan tautan internal keputusan")
		}
		if !strings.Contains(m, `| Wawawa \| web | 3 | 1 | 0 |`) || !strings.Contains(m, "- **Konteks:** Server dev mati karena OOM") {
			t.Errorf("markdown kurang:\n%s", m)
		}
		if personal != strings.Contains(m, "Daftar PR direview (1)") {
			t.Errorf("daftar PR hanya untuk versi pribadi (personal=%v)", personal)
		}
		for _, tpl := range []string{"print.html", "slides.html"} {
			h, err := renderHTML(tpl, doc)
			if err != nil {
				t.Fatal(tpl, err)
			}
			s := string(h)
			if !strings.Contains(s, "Runut") || !strings.Contains(s, `src="data:image/png;base64,`) {
				t.Errorf("%s: logo Runut harus tersedia saat laporan dibuka tanpa jaringan", tpl)
			}
			externalURL := strings.Contains(s, `href="https://x.test/a|b"`) || strings.Contains(s, `href="https://x.test/a%7cb"`)
			if personal && tpl == "print.html" && (!strings.Contains(s, `href="http://localhost:7777/catatan/42"`) || !externalURL) {
				t.Errorf("%s: URL kegiatan harus memakai basis absolut hanya untuk tautan internal: %s", tpl, s)
			}
			if personal && tpl == "slides.html" {
				for _, want := range []string{
					`href="http://localhost:7777/catatan/decision"`,
					`href="http://localhost:7777/catatan/42"`,
					`href="https://x.test/a%7cb"`, `class="record-link"`,
					`text-overflow:ellipsis`, `target="_blank"`,
					`closest('a,button')`, `closest('a,button,input`,
				} {
					if !strings.Contains(s, want) {
						t.Errorf("slides harus merender tautan record dengan aman, tidak menemukan %q", want)
					}
				}
			}
			if strings.Contains(s, "Analisa <server>") || !strings.Contains(s, "Analisa &lt;server&gt;") {
				t.Errorf("%s: judul harus di-escape", tpl)
			}
			if !strings.Contains(s, "<b>74 PR direview</b>") {
				t.Errorf("%s: penanda tebal tidak diubah", tpl)
			}
		}
		x, err := renderXLSX(doc)
		if err != nil {
			t.Fatal(err)
		}
		f, err := excelize.OpenReader(bytes.NewReader(x))
		if err != nil {
			t.Fatal(err)
		}
		want := 5
		if personal {
			want = 7
		}
		if n := len(f.GetSheetList()); n != want {
			t.Errorf("jumlah sheet %d, harus %d (%v)", n, want, f.GetSheetList())
		}
		links, err := f.GetCellValue("Kegiatan", "K2")
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(links, "http://localhost:7777/catatan/42") || !strings.Contains(links, "https://x.test/a|b") {
			t.Errorf("XLSX harus mengabsolutkan link internal dan mempertahankan link eksternal: %q", links)
		}
	}
}

func TestIsInternalLink(t *testing.T) {
	tests := []struct {
		url  string
		want bool
	}{
		{"/catatan/42", true},
		{"/", true},
		{"//example.test/path", false},
		{"/\\example.test/path", false},
		{"/catatan\\42", false},
		{"/\t/example.test/path", false},
		{"/\r/example.test/path", false},
		{"/\n/example.test/path", false},
		{"https://example.test", false},
		{"catatan/42", false},
	}
	for _, tt := range tests {
		t.Run(tt.url, func(t *testing.T) {
			if got := isInternalLink(tt.url); got != tt.want {
				t.Errorf("isInternalLink(%q) = %v, want %v", tt.url, got, tt.want)
			}
		})
	}
}
