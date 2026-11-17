package github

import (
	"context"
	"strconv"
	"strings"
	"time"
)

// QueueKind: kenapa PR masuk antrean.
const (
	QueueReview  = "review"         // review diminta langsung ke saya
	QueueUpdated = "updated"        // ada commit baru setelah review terakhir saya
	QueueWaiting = "waiting_author" // review terakhir saya request changes, belum ada commit baru
)

// QueueItem adalah satu PR terbuka di antrean review (bukan catatan kerja).
type QueueItem struct {
	Repo, RepoName, Title, URL string
	Number                     int
	AuthorLogin                string
	Kind                       string
	Rereview                   bool // review diminta lagi setelah saya pernah review
	Since                      time.Time
	Additions, Deletions       int
	ChangedFiles               int
	NewCommits                 int    // jumlah commit setelah review terakhir saya (kind updated)
	MyLastState                string // APPROVED | CHANGES_REQUESTED | COMMENTED, kosong bila belum pernah
	MyLastReviewAt             *time.Time
	UpdatedAt                  time.Time
}

type queuePR struct {
	Number       int                     `json:"number"`
	Title        string                  `json:"title"`
	URL          string                  `json:"url"`
	IsDraft      bool                    `json:"isDraft"`
	CreatedAt    time.Time               `json:"createdAt"`
	UpdatedAt    time.Time               `json:"updatedAt"`
	HeadRefOid   string                  `json:"headRefOid"`
	Additions    int                     `json:"additions"`
	Deletions    int                     `json:"deletions"`
	ChangedFiles int                     `json:"changedFiles"`
	Author       *struct{ Login string } `json:"author"`
	Repository   struct {
		NameWithOwner string `json:"nameWithOwner"`
		Name          string `json:"name"`
	} `json:"repository"`
	TimelineItems struct {
		Nodes []struct {
			CreatedAt         time.Time               `json:"createdAt"`
			RequestedReviewer *struct{ Login string } `json:"requestedReviewer"`
		} `json:"nodes"`
	} `json:"timelineItems"`
	Reviews struct {
		Nodes []struct {
			State       string    `json:"state"`
			SubmittedAt time.Time `json:"submittedAt"`
			Commit      *struct {
				OID string `json:"oid"`
			} `json:"commit"`
		} `json:"nodes"`
	} `json:"reviews"`
	Commits struct {
		Nodes []struct {
			Commit struct {
				OID           string    `json:"oid"`
				CommittedDate time.Time `json:"committedDate"`
			} `json:"commit"`
		} `json:"nodes"`
	} `json:"commits"`
}

const queueQuery = `query($q: String!, $after: String, $login: String!) {
  search(query: $q, type: ISSUE, first: 25, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      number title url isDraft createdAt updatedAt headRefOid additions deletions changedFiles
      author { login }
      repository { nameWithOwner name }
      timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: 20) {
        nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on User { login } } } }
      }
      reviews(author: $login, last: 10) { nodes { state submittedAt commit { oid } } }
      commits(last: 100) { nodes { commit { oid committedDate } } }
    } }
  }
}`

func (c *Client) searchQueue(ctx context.Context, q, login string) ([]queuePR, error) {
	var all []queuePR
	var after *string
	for page := 0; page < 8; page++ {
		var out struct {
			Search struct {
				PageInfo struct {
					HasNextPage bool   `json:"hasNextPage"`
					EndCursor   string `json:"endCursor"`
				} `json:"pageInfo"`
				Nodes []queuePR `json:"nodes"`
			} `json:"search"`
		}
		if err := c.graphql(ctx, queueQuery, map[string]any{"q": q, "after": after, "login": login}, &out); err != nil {
			return nil, err
		}
		for _, n := range out.Search.Nodes {
			if n.Number != 0 && !n.IsDraft {
				all = append(all, n)
			}
		}
		if !out.Search.PageInfo.HasNextPage {
			break
		}
		cur := out.Search.PageInfo.EndCursor
		after = &cur
	}
	return all, nil
}

// ReviewQueue mengambil PR terbuka (bukan draft) yang meminta review saya langsung, plus PR terbuka
// yang pernah saya review: ada commit baru sejak review terakhir saya, atau masih menunggu author.
func (c *Client) ReviewQueue(ctx context.Context, login string) ([]QueueItem, error) {
	requested, err := c.searchQueue(ctx, "is:pr is:open archived:false user-review-requested:"+login, login)
	if err != nil {
		return nil, err
	}
	reviewed, err := c.searchQueue(ctx, "is:pr is:open archived:false reviewed-by:"+login, login)
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	var items []QueueItem
	for _, pr := range requested {
		it := baseItem(pr)
		seen[it.Repo+"#"+strconv.Itoa(it.Number)] = true
		it.Kind = QueueReview
		it.Since = pr.CreatedAt
		for _, ev := range pr.TimelineItems.Nodes {
			if ev.RequestedReviewer != nil && strings.EqualFold(ev.RequestedReviewer.Login, login) && ev.CreatedAt.After(it.Since) {
				it.Since = ev.CreatedAt
			}
		}
		it.Rereview = it.MyLastState != ""
		items = append(items, it)
	}
	for _, pr := range reviewed {
		it := baseItem(pr)
		if seen[it.Repo+"#"+strconv.Itoa(it.Number)] || it.MyLastReviewAt == nil {
			continue
		}
		last := lastReview(pr)
		it.NewCommits, it.Since = newCommitsSince(pr, last.oid, *it.MyLastReviewAt)
		switch {
		case it.NewCommits > 0:
			it.Kind = QueueUpdated
		case it.MyLastState == "CHANGES_REQUESTED":
			it.Kind, it.Since = QueueWaiting, *it.MyLastReviewAt
		default:
			continue // sudah approve / komentar dan tidak ada yang berubah
		}
		items = append(items, it)
	}
	return items, nil
}

type myReview struct {
	state string
	at    time.Time
	oid   string
}

// lastReview: review terakhir saya yang sudah dikirim (PENDING & DISMISSED diabaikan).
func lastReview(pr queuePR) myReview {
	var r myReview
	for _, n := range pr.Reviews.Nodes {
		switch n.State {
		case "APPROVED", "CHANGES_REQUESTED", "COMMENTED":
		default:
			continue
		}
		if n.SubmittedAt.Before(r.at) {
			continue
		}
		r = myReview{state: n.State, at: n.SubmittedAt}
		if n.Commit != nil {
			r.oid = n.Commit.OID
		}
	}
	return r
}

func baseItem(pr queuePR) QueueItem {
	it := QueueItem{
		Repo: pr.Repository.NameWithOwner, RepoName: pr.Repository.Name, Title: pr.Title, URL: pr.URL, Number: pr.Number,
		Additions: pr.Additions, Deletions: pr.Deletions, ChangedFiles: pr.ChangedFiles, UpdatedAt: pr.UpdatedAt,
	}
	if pr.Author != nil {
		it.AuthorLogin = pr.Author.Login
	}
	if r := lastReview(pr); !r.at.IsZero() {
		it.MyLastState = r.state
		at := r.at
		it.MyLastReviewAt = &at
	}
	return it
}

// newCommitsSince menghitung commit setelah commit yang saya review (cara yang sama dengan PR Monitor:
// head PR ≠ commit review). Bila commit review tidak ada lagi (force push), pakai waktu review.
// Mengembalikan juga waktu commit baru terakhir.
func newCommitsSince(pr queuePR, reviewedOID string, reviewedAt time.Time) (int, time.Time) {
	nodes := pr.Commits.Nodes
	if reviewedOID != "" && reviewedOID == pr.HeadRefOid {
		return 0, time.Time{}
	}
	idx := -1
	for i, n := range nodes {
		if reviewedOID != "" && n.Commit.OID == reviewedOID {
			idx = i
		}
	}
	var count int
	var latest time.Time
	for i, n := range nodes {
		if (idx >= 0 && i > idx) || (idx < 0 && n.Commit.CommittedDate.After(reviewedAt)) {
			count++
			if n.Commit.CommittedDate.After(latest) {
				latest = n.Commit.CommittedDate
			}
		}
	}
	if count == 0 && reviewedOID != "" && reviewedOID != pr.HeadRefOid && idx < 0 {
		// Force push dengan tanggal commit lama: tetap dianggap ada perubahan.
		count, latest = 1, pr.UpdatedAt
	}
	return count, latest
}
