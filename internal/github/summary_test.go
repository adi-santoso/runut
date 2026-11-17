package github

import (
	"testing"
	"time"
)

func rv(state, at string, comments int) Review {
	t, _ := time.Parse(time.RFC3339, at)
	r := Review{State: state, SubmittedAt: t}
	r.Comments.TotalCount = comments
	return r
}

func TestSummarize(t *testing.T) {
	wib, _ := time.LoadLocation("Asia/Jakarta")
	cases := []struct {
		name     string
		reviews  []Review
		date     string
		result   string
		round    int
		comments int
	}{
		{"langsung approve", []Review{rv("APPROVED", "2026-11-12T03:00:00Z", 0)}, "2026-11-12", "approved", 1, 0},
		{"RC lalu approve", []Review{rv("APPROVED", "2026-11-10T09:00:00Z", 0), rv("CHANGES_REQUESTED", "2026-11-10T04:00:00Z", 2)}, "2026-11-10", "approved", 2, 2},
		{"komentar lalu RC", []Review{rv("COMMENTED", "2026-11-06T09:44:33Z", 12), rv("CHANGES_REQUESTED", "2026-11-09T03:18:02Z", 3)}, "2026-11-06", "changes_requested", 1, 15},
		{"hanya komentar", []Review{rv("COMMENTED", "2026-11-09T04:29:03Z", 0)}, "2026-11-09", "commented", 1, 0},
		// 23:30 UTC = 06:30 WIB hari berikutnya
		{"lintas tengah malam", []Review{rv("APPROVED", "2026-11-04T23:30:00Z", 0)}, "2026-11-05", "approved", 1, 0},
	}
	for _, c := range cases {
		s, ok := Summarize(c.reviews, wib)
		if !ok || s.ReviewDate.Format("2006-01-02") != c.date || s.Result != c.result || s.Round != c.round || s.Comments != c.comments {
			t.Errorf("%s: dapat %+v", c.name, s)
		}
	}
	if _, ok := Summarize(nil, wib); ok {
		t.Error("tanpa review harus false")
	}
}
