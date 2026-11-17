package github

import (
	"testing"
	"time"
)

func prWith(head string, commits ...string) queuePR {
	var pr queuePR
	pr.HeadRefOid = head
	base := time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)
	for i, c := range commits {
		n := struct {
			Commit struct {
				OID           string    `json:"oid"`
				CommittedDate time.Time `json:"committedDate"`
			} `json:"commit"`
		}{}
		n.Commit.OID, n.Commit.CommittedDate = c, base.Add(time.Duration(i)*time.Hour)
		pr.Commits.Nodes = append(pr.Commits.Nodes, n)
	}
	return pr
}

func TestNewCommitsSince(t *testing.T) {
	at := time.Date(2026, 11, 10, 1, 30, 0, 0, time.UTC)
	cases := []struct {
		name string
		pr   queuePR
		oid  string
		want int
	}{
		{"belum berubah", prWith("b", "a", "b"), "b", 0},
		{"dua commit baru", prWith("d", "a", "b", "c", "d"), "b", 2},
		{"force push → pakai waktu review", prWith("y", "x", "y", "z"), "gone", 1},
		{"force push tanggal lama", prWith("x", "x"), "gone", 1},
	}
	for _, c := range cases {
		if got, _ := newCommitsSince(c.pr, c.oid, at); got != c.want {
			t.Errorf("%s: dapat %d, mau %d", c.name, got, c.want)
		}
	}
}

func TestLastReviewIgnoresPending(t *testing.T) {
	var pr queuePR
	add := func(state string, h int) {
		n := struct {
			State       string    `json:"state"`
			SubmittedAt time.Time `json:"submittedAt"`
			Commit      *struct {
				OID string `json:"oid"`
			} `json:"commit"`
		}{State: state, SubmittedAt: time.Date(2026, 11, 10, h, 0, 0, 0, time.UTC)}
		pr.Reviews.Nodes = append(pr.Reviews.Nodes, n)
	}
	add("CHANGES_REQUESTED", 1)
	add("APPROVED", 2)
	add("PENDING", 3)
	if r := lastReview(pr); r.state != "APPROVED" {
		t.Fatalf("dapat %q", r.state)
	}
}
