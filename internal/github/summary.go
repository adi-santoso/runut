package github

import (
	"sort"
	"time"
)

// Summary adalah ringkasan review saya pada satu PR.
type Summary struct {
	FirstReviewAt time.Time
	LastReviewAt  time.Time
	ReviewDate    time.Time // tanggal review pertama dalam zona lokal (WIB), jam 00:00 UTC
	Result        string    // approved | changes_requested | commented
	Round         int
	Comments      int
}

// Summarize menerapkan aturan pencatatan:
//   - tanggal = review pertama (zona lokal)
//   - hasil = keputusan terakhir yang bukan COMMENTED
//   - ronde = jumlah CHANGES_REQUESTED + 1 bila approved, selain itu max(jumlah, 1)
func Summarize(reviews []Review, loc *time.Location) (Summary, bool) {
	var rs []Review
	for _, r := range reviews {
		if r.State != "PENDING" && !r.SubmittedAt.IsZero() {
			rs = append(rs, r)
		}
	}
	if len(rs) == 0 {
		return Summary{}, false
	}
	sort.Slice(rs, func(i, j int) bool { return rs[i].SubmittedAt.Before(rs[j].SubmittedAt) })
	s := Summary{FirstReviewAt: rs[0].SubmittedAt, LastReviewAt: rs[len(rs)-1].SubmittedAt, Result: "commented"}
	local := rs[0].SubmittedAt.In(loc)
	s.ReviewDate = time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	changes := 0
	for _, r := range rs {
		s.Comments += r.Comments.TotalCount
		switch r.State {
		case "APPROVED":
			s.Result = "approved"
		case "CHANGES_REQUESTED":
			s.Result = "changes_requested"
			changes++
		case "DISMISSED":
			// keputusan dibatalkan; hasil sebelumnya tetap dipakai
		}
	}
	if s.Result == "approved" {
		s.Round = changes + 1
	} else {
		s.Round = max(changes, 1)
	}
	return s, true
}
