package quickparse

import (
	"testing"
	"time"
)

var (
	today      = time.Date(2026, 11, 17, 0, 0, 0, 0, time.UTC) // Selasa
	projects   = []Named{{1, "Wawawa", ""}, {2, "Pixelatee", ""}, {3, "finance-raycare", ""}, {4, "finpro-ertiga", ""}, {5, "raycare", ""}}
	categories = []Named{{10, "PR Review", ""}, {11, "Keputusan Teknis", ""}, {12, "Analisa", ""}, {13, "Meeting", ""},
		{14, "Incident/Bug", ""}, {15, "Lainnya", ""}, {16, "1:1/Mentoring", ""}}
	people = []Named{{20, "Anas Maruf", "AnasMaruf"}, {21, "subkhi-mashadi", "subkhi-mashadi"}}
)

func d(s string) time.Time { t, _ := time.Parse("2006-01-02", s); return t }

func TestFullLine(t *testing.T) {
	r := Parse("Diskusi arsitektur refund QRIS #wawawa @keputusan 45m kemarin +anas", today, projects, categories, people)
	if r.Title != "Diskusi arsitektur refund QRIS" || r.ProjectName != "Wawawa" || r.Category != "Keputusan Teknis" ||
		*r.DurationMin != 45 || !r.Date.Equal(d("2026-11-16")) || len(r.PersonIDs) != 1 || r.Status != "done" || len(r.Warnings) != 0 {
		t.Fatalf("hasil salah: %+v", r)
	}
}

func TestTimeRangeComputesDuration(t *testing.T) {
	r := Parse("Weekly progress #wawawa 09:00-10:30", today, projects, categories, people)
	if r.StartTime != "09:00" || r.EndTime != "10:30" || *r.DurationMin != 90 || r.Category != "Meeting" {
		t.Fatalf("hasil salah: %+v", r)
	}
}

func TestDates(t *testing.T) {
	cases := map[string]string{
		"x jumat":         "2026-11-13",
		"x jumat kemarin": "2026-11-13",
		"x selasa":        "2026-11-17", // hari ini
		"x selasa lalu":   "2026-11-10",
		"x 12/11":         "2026-11-12",
		"x 25/12":         "2025-12-25", // tanpa tahun & di depan → tahun lalu
		"x 2026-10-05":    "2026-10-05",
		"x hari ini":      "2026-11-17",
	}
	for in, want := range cases {
		if got := Parse(in, today, projects, categories, people).Date; !got.Equal(d(want)) {
			t.Errorf("%q → %s, mau %s", in, got.Format("2006-01-02"), want)
		}
	}
}

func TestDurationsAndFlags(t *testing.T) {
	r := Parse("Analisa server dev mati (px playground - OOM) #pixelatee 1.5j !todo !tinggi", today, projects, categories, people)
	if *r.DurationMin != 90 || r.Status != "todo" || r.Priority != "tinggi" || r.Category != "Incident/Bug" {
		t.Fatalf("hasil salah: %+v", r)
	}
}

func TestAmbiguousAndUnknown(t *testing.T) {
	r := Parse("Cek sesuatu #fin #tidakada @entah", today, projects, categories, people)
	if r.ProjectID != nil || len(r.Warnings) != 4 || r.Category != "Lainnya" || r.Title != "Cek sesuatu" {
		t.Fatalf("hasil salah: %+v", r)
	}
	// "#raycare" harus cocok persis walau "finance-raycare" juga mengandung kata itu
	if r := Parse("x #raycare", today, projects, categories, people); r.ProjectName != "raycare" {
		t.Fatalf("raycare: %+v", r)
	}
}
