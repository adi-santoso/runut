// Package github menarik PR yang saya review lewat GitHub GraphQL API.
// Token diambil dari `gh auth token` setiap kali sync, tidak disimpan.
package github

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"time"
)

type Client struct {
	HTTP  *http.Client
	token string
}

func ghBinary() string {
	if p, err := exec.LookPath("gh"); err == nil {
		return p
	}
	for _, p := range []string{"/opt/homebrew/bin/gh", "/usr/local/bin/gh"} {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return "gh"
}

// NewFromGH memakai login `gh` yang sudah ada di mesin.
func NewFromGH(ctx context.Context) (*Client, error) {
	out, err := exec.CommandContext(ctx, ghBinary(), "auth", "token").Output()
	if err != nil {
		return nil, fmt.Errorf("gh auth token gagal (sudah login `gh auth login`?): %w", err)
	}
	return &Client{HTTP: &http.Client{Timeout: 60 * time.Second}, token: strings.TrimSpace(string(out))}, nil
}

func (c *Client) graphql(ctx context.Context, query string, vars map[string]any, out any) error {
	body, _ := json.Marshal(map[string]any{"query": query, "variables": vars})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.github.com/graphql", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "bearer "+c.token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	var env struct {
		Data   json.RawMessage `json:"data"`
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&env); err != nil {
		return fmt.Errorf("GitHub %s: %w", resp.Status, err)
	}
	if len(env.Errors) > 0 {
		return fmt.Errorf("GitHub: %s", env.Errors[0].Message)
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GitHub %s", resp.Status)
	}
	return json.Unmarshal(env.Data, out)
}

// Viewer mengembalikan login akun yang dipakai `gh`.
func (c *Client) Viewer(ctx context.Context) (string, error) {
	var out struct {
		Viewer struct{ Login string } `json:"viewer"`
	}
	err := c.graphql(ctx, `query { viewer { login } }`, nil, &out)
	return out.Viewer.Login, err
}

type Review struct {
	ID          int64     `json:"databaseId"`
	State       string    `json:"state"`
	SubmittedAt time.Time `json:"submittedAt"`
	Comments    struct {
		TotalCount int `json:"totalCount"`
	} `json:"comments"`
}

type Commit struct {
	Commit struct {
		OID             string    `json:"oid"`
		MessageHeadline string    `json:"messageHeadline"`
		URL             string    `json:"url"`
		CommittedDate   time.Time `json:"committedDate"`
		Author          struct {
			User *struct{ Login string } `json:"user"`
		} `json:"author"`
	} `json:"commit"`
}

type PR struct {
	Number       int                     `json:"number"`
	Title        string                  `json:"title"`
	URL          string                  `json:"url"`
	State        string                  `json:"state"` // OPEN | MERGED | CLOSED
	BaseRefName  string                  `json:"baseRefName"`
	HeadRefName  string                  `json:"headRefName"`
	ChangedFiles int                     `json:"changedFiles"`
	Additions    int                     `json:"additions"`
	Deletions    int                     `json:"deletions"`
	Author       *struct{ Login string } `json:"author"`
	Repository   struct {
		NameWithOwner string `json:"nameWithOwner"`
		Name          string `json:"name"`
	} `json:"repository"`
	Commits struct {
		TotalCount int      `json:"totalCount"`
		Nodes      []Commit `json:"nodes"`
	} `json:"commits"`
	Reviews struct {
		Nodes []Review `json:"nodes"`
	} `json:"reviews"`
}

const searchQuery = `query($q: String!, $after: String, $login: String!) {
  search(query: $q, type: ISSUE, first: 25, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      number title url state baseRefName headRefName changedFiles additions deletions
      author { login }
      repository { nameWithOwner name }
      commits(first: 100) { totalCount nodes { commit { oid messageHeadline url committedDate author { user { login } } } } }
      reviews(first: 100, author: $login) { nodes { databaseId state submittedAt comments { totalCount } } }
    } }
  }
}`

// ReviewedSince mencari PR yang saya review dan diperbarui sejak tanggal tersebut.
func (c *Client) ReviewedSince(ctx context.Context, login string, since time.Time) ([]PR, error) {
	q := fmt.Sprintf("is:pr reviewed-by:%s updated:>=%s", login, since.Format("2006-01-02"))
	var all []PR
	var after *string
	for page := 0; page < 40; page++ {
		var out struct {
			Search struct {
				PageInfo struct {
					HasNextPage bool   `json:"hasNextPage"`
					EndCursor   string `json:"endCursor"`
				} `json:"pageInfo"`
				Nodes []PR `json:"nodes"`
			} `json:"search"`
		}
		if err := c.graphql(ctx, searchQuery, map[string]any{"q": q, "after": after, "login": login}, &out); err != nil {
			return nil, err
		}
		for _, n := range out.Search.Nodes {
			if n.Number != 0 {
				all = append(all, n)
			}
		}
		if !out.Search.PageInfo.HasNextPage {
			return all, nil
		}
		cur := out.Search.PageInfo.EndCursor
		after = &cur
	}
	return all, nil
}
