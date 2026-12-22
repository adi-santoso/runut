package notes

import (
	"regexp"
	"strconv"
)

// Ref adalah rujukan entitas yang ditemukan dalam tautan Markdown Runut.
type Ref struct {
	Kind string
	ID   int64
}

var refLinkPattern = regexp.MustCompile(`\]\((?:runut|catatanku)://([a-z_]+)/([^)/?#]+)\)`)

// ParseRefs mengambil tautan internal yang valid, mempertahankan urutan kemunculan dan menghapus duplikat.
func ParseRefs(markdown string) []Ref {
	seen := make(map[Ref]bool)
	var refs []Ref
	for _, match := range refLinkPattern.FindAllStringSubmatch(markdown, -1) {
		kind := match[1]
		switch kind {
		case "project", "person", "pull_request", "activity", "decision", "note":
		default:
			continue
		}
		id, err := strconv.ParseInt(match[2], 10, 64)
		if err != nil || id < 1 {
			continue
		}
		ref := Ref{Kind: kind, ID: id}
		if !seen[ref] {
			refs = append(refs, ref)
			seen[ref] = true
		}
	}
	return refs
}
