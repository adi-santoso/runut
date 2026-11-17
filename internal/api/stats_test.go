package api

import (
	"strings"
	"testing"
)

func TestNarrativeSprintSelesai(t *testing.T) {
	sm := StatsSummary{
		Period:       PeriodInfo{Kind: PeriodInfoKindSprint, Label: "Sprint 13"},
		Previous:     &PreviousStats{Period: PeriodInfo{Label: "Sprint 12"}, PullRequests: 50},
		PullRequests: PrStats{Total: 75, ApprovedDirect: 60, NeededRevision: 15, Projects: 3},
		ByProject:    []ProjectStat{{Name: "Wawawa", PullRequests: 40}, {Name: "raycare", PullRequests: 30}, {Name: "x", PullRequests: 5}},
		ByCategory:   []CategoryStat{{Name: "Meeting", Activities: 2}, {Name: "Analisa", Activities: 1}},
		ByAuthor:     []AuthorStat{{Login: "budi", PullRequests: 10, NeededRevision: 6}},
	}
	sm.Decisions.Total = 1
	personal := narrative(sm, []string{"Batasi memori container"}, true)
	mgmt := narrative(sm, []string{"Batasi memori container"}, false)
	for _, want := range []string{
		"Sprint 13 ditutup dengan **75 PR direview** di 3 project, naik 50% dari Sprint 12 (50).",
		"Fokus terbesar di **Wawawa (40 PR)** dan **raycare (30)**.",
		"15 PR butuh revisi, semuanya sudah approve.",
		"Di luar review: 2 Meeting dan 1 Analisa, serta **1 keputusan teknis**.",
		"Sorotan: Batasi memori container.",
	} {
		if !strings.Contains(personal, want) || !strings.Contains(mgmt, want) {
			t.Errorf("kalimat hilang: %q\npribadi: %s\nmanajemen: %s", want, personal, mgmt)
		}
	}
	if !strings.Contains(personal, "Langsung approve 60 dari 75 PR (80%).") || !strings.Contains(personal, "Revisi terbanyak pada PR budi (6 dari 10).") {
		t.Errorf("versi pribadi kurang lengkap: %s", personal)
	}
	if strings.Contains(mgmt, "Langsung approve") || strings.Contains(mgmt, "budi") {
		t.Errorf("versi manajemen tidak boleh memuat rasio approve/author: %s", mgmt)
	}
}

func TestNarrativeBerjalanTanpaPersen(t *testing.T) {
	sm := StatsSummary{
		Period:       PeriodInfo{Kind: PeriodInfoKindSprint, Label: "Sprint 14", Running: true},
		Previous:     &PreviousStats{Period: PeriodInfo{Label: "Sprint 13"}, PullRequests: 74},
		PullRequests: PrStats{Total: 8, ApprovedDirect: 6, NeededRevision: 2, WaitingAuthor: 1, Projects: 1},
		ByProject:    []ProjectStat{{Name: "Wawawa", PullRequests: 8}},
	}
	got := narrative(sm, nil, false)
	want := "Sprint 14 sedang berjalan: **8 PR direview** di 1 project sejauh ini (Sprint 13: 74 PR). 2 PR butuh revisi; 1 masih menunggu perbaikan author."
	if got != want {
		t.Errorf("\n got: %s\nwant: %s", got, want)
	}
}

func TestSearchPatterns(t *testing.T) {
	q := "  refund  50%_x "
	got := searchPatterns(&q)
	if len(got) != 2 || got[0] != "%refund%" || got[1] != `%50\%\_x%` {
		t.Errorf("got %q", got)
	}
	empty := "   "
	if searchPatterns(&empty) != nil || searchPatterns(nil) != nil {
		t.Error("kata kunci kosong harus nil")
	}
}

func TestJoinID(t *testing.T) {
	if got := joinID([]string{"a", "b", "c"}); got != "a, b, dan c" {
		t.Errorf("got %q", got)
	}
}
