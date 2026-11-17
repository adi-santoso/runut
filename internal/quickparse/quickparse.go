// Package quickparse mengenali satu baris teks catat cepat, mis.
// "Diskusi refund QRIS #wawawa @keputusan 45m kemarin 09:00-10:30 +anas".
// Berbasis aturan (bukan AI) supaya hasilnya bisa ditebak dan sama untuk web maupun Claude.
package quickparse

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type Named struct {
	ID    int64
	Name  string
	Alias string // mis. github login untuk orang
}

type Token struct {
	Text string
	Kind string // project | category | duration | time | date | status | priority | person
	OK   bool
}

type Result struct {
	Date        time.Time
	StartTime   string // "HH:MM" atau ""
	EndTime     string
	DurationMin *int
	ProjectID   *int64
	ProjectName string
	CategoryID  int64
	Category    string
	Title       string
	Status      string // todo | in_progress | blocked | done
	Priority    string // rendah | sedang | tinggi | ""
	PersonIDs   []int64
	Tokens      []Token
	Warnings    []string
}

var (
	reDuration = regexp.MustCompile(`^(\d+(?:[.,]\d+)?)(m|mnt|menit|min|j|jam|h|hr)$`)
	reRange    = regexp.MustCompile(`^(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})$`)
	reDMY      = regexp.MustCompile(`^(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?$`)
	reISO      = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

var weekdays = map[string]time.Weekday{
	"minggu": time.Sunday, "senin": time.Monday, "selasa": time.Tuesday, "rabu": time.Wednesday,
	"kamis": time.Thursday, "jumat": time.Friday, "jum'at": time.Friday, "sabtu": time.Saturday,
}

// categoryAliases memetakan kata setelah @ ke nama kategori bawaan.
var categoryAliases = map[string]string{
	"keputusan": "Keputusan Teknis", "decision": "Keputusan Teknis", "adr": "Keputusan Teknis",
	"analisa": "Analisa", "analisis": "Analisa", "investigasi": "Analisa",
	"meeting": "Meeting", "rapat": "Meeting", "meet": "Meeting",
	"incident": "Incident/Bug", "insiden": "Incident/Bug", "bug": "Incident/Bug",
	"coding": "Coding", "code": "Coding", "ngoding": "Coding",
	"planning": "Planning", "plan": "Planning",
	"docs": "Dokumentasi", "doc": "Dokumentasi", "dokumentasi": "Dokumentasi",
	"1on1": "1:1/Mentoring", "1:1": "1:1/Mentoring", "mentoring": "1:1/Mentoring",
	"arsitektur": "Arsitektur", "architecture": "Arsitektur",
	"review": "PR Review", "lainnya": "Lainnya",
}

// guessWords: bila kategori tidak disebut, tebak dari kata di judul.
var guessWords = []struct {
	words    []string
	category string
}{
	{[]string{"meeting", "rapat", "weekly", "retro", "standup", "stand-up", "sync", "demo"}, "Meeting"},
	{[]string{"insiden", "incident", "bug", "down", "mati", "oom", "error", "outage", "hotfix"}, "Incident/Bug"},
	{[]string{"analisa", "analisis", "investigasi", "riset"}, "Analisa"},
	{[]string{"memutuskan", "keputusan", "putuskan"}, "Keputusan Teknis"},
	{[]string{"spek", "spec", "dokumentasi", "docs"}, "Dokumentasi"},
	{[]string{"1:1", "1on1", "mentoring", "coaching"}, "1:1/Mentoring"},
	{[]string{"planning", "sprint planning", "grooming", "refinement"}, "Planning"},
}

func norm(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// match: sama persis (setelah dinormalisasi), lalu awalan yang unik.
func match(token string, items []Named) (Named, bool) {
	t := norm(token)
	if t == "" {
		return Named{}, false
	}
	for _, it := range items {
		if norm(it.Name) == t || (it.Alias != "" && norm(it.Alias) == t) {
			return it, true
		}
	}
	var found []Named
	for _, it := range items {
		if strings.HasPrefix(norm(it.Name), t) || (it.Alias != "" && strings.HasPrefix(norm(it.Alias), t)) {
			found = append(found, it)
		}
	}
	if len(found) == 1 {
		return found[0], true
	}
	return Named{}, false
}

// Parse mengenali teks. today = tanggal lokal (WIB) tanpa jam.
func Parse(text string, today time.Time, projects, categories, people []Named) Result {
	r := Result{Date: today, Status: "done"}
	words := strings.Fields(text)
	var title []string
	categorySet := false
	lower := func(i int) string { return strings.ToLower(words[i]) }

	for i := 0; i < len(words); i++ {
		w := words[i]
		lw := lower(i)
		switch {
		case strings.HasPrefix(w, "#") && len(w) > 1:
			if p, ok := match(w[1:], projects); ok {
				id := p.ID
				r.ProjectID, r.ProjectName = &id, p.Name
				r.Tokens = append(r.Tokens, Token{w, "project", true})
			} else {
				r.Tokens = append(r.Tokens, Token{w, "project", false})
				r.Warnings = append(r.Warnings, fmt.Sprintf("project %q tidak dikenali", w[1:]))
			}
		case strings.HasPrefix(w, "@") && len(w) > 1:
			name := w[1:]
			if alias, ok := categoryAliases[strings.ToLower(name)]; ok {
				name = alias
			}
			if c, ok := match(name, categories); ok {
				r.CategoryID, r.Category, categorySet = c.ID, c.Name, true
				r.Tokens = append(r.Tokens, Token{w, "category", true})
			} else {
				r.Tokens = append(r.Tokens, Token{w, "category", false})
				r.Warnings = append(r.Warnings, fmt.Sprintf("kategori %q tidak dikenali", w[1:]))
			}
		case strings.HasPrefix(w, "+") && len(w) > 1:
			if p, ok := match(w[1:], people); ok {
				r.PersonIDs = append(r.PersonIDs, p.ID)
				r.Tokens = append(r.Tokens, Token{w, "person", true})
			} else {
				r.Tokens = append(r.Tokens, Token{w, "person", false})
				r.Warnings = append(r.Warnings, fmt.Sprintf("orang %q tidak dikenali", w[1:]))
			}
		case strings.HasPrefix(w, "!") && len(w) > 1:
			switch strings.ToLower(w[1:]) {
			case "todo":
				r.Status = "todo"
			case "progress", "proses", "wip":
				r.Status = "in_progress"
			case "blocked", "blok":
				r.Status = "blocked"
			case "tinggi", "high", "penting":
				r.Priority = "tinggi"
				r.Tokens = append(r.Tokens, Token{w, "priority", true})
				continue
			case "sedang", "medium":
				r.Priority = "sedang"
				r.Tokens = append(r.Tokens, Token{w, "priority", true})
				continue
			case "rendah", "low":
				r.Priority = "rendah"
				r.Tokens = append(r.Tokens, Token{w, "priority", true})
				continue
			default:
				title = append(title, w)
				continue
			}
			r.Tokens = append(r.Tokens, Token{w, "status", true})
		case reDuration.MatchString(lw):
			m := reDuration.FindStringSubmatch(lw)
			n, _ := strconv.ParseFloat(strings.Replace(m[1], ",", ".", 1), 64)
			if m[2] != "m" && m[2] != "mnt" && m[2] != "menit" && m[2] != "min" {
				n *= 60
			}
			mins := int(n + 0.5)
			r.DurationMin = &mins
			r.Tokens = append(r.Tokens, Token{w, "duration", true})
		case reRange.MatchString(w):
			m := reRange.FindStringSubmatch(w)
			h1, _ := strconv.Atoi(m[1])
			h2, _ := strconv.Atoi(m[3])
			if h1 > 23 || h2 > 23 {
				title = append(title, w)
				continue
			}
			r.StartTime = fmt.Sprintf("%02d:%s", h1, m[2])
			r.EndTime = fmt.Sprintf("%02d:%s", h2, m[4])
			r.Tokens = append(r.Tokens, Token{w, "time", true})
		case lw == "hari" && i+1 < len(words) && lower(i+1) == "ini":
			r.Date = today
			r.Tokens = append(r.Tokens, Token{w + " " + words[i+1], "date", true})
			i++
		case lw == "kemarin" || lw == "kemaren":
			r.Date = today.AddDate(0, 0, -1)
			r.Tokens = append(r.Tokens, Token{w, "date", true})
		case isWeekday(lw):
			d := lastWeekday(today, weekdays[strings.TrimRight(lw, ",")])
			tok := w
			if i+1 < len(words) && (lower(i+1) == "kemarin" || lower(i+1) == "lalu") {
				if d.Equal(today) {
					d = d.AddDate(0, 0, -7)
				}
				tok += " " + words[i+1]
				i++
			}
			r.Date = d
			r.Tokens = append(r.Tokens, Token{tok, "date", true})
		case reDMY.MatchString(w):
			m := reDMY.FindStringSubmatch(w)
			day, _ := strconv.Atoi(m[1])
			mon, _ := strconv.Atoi(m[2])
			year := today.Year()
			if m[3] != "" {
				year, _ = strconv.Atoi(m[3])
				if year < 100 {
					year += 2000
				}
			}
			d := time.Date(year, time.Month(mon), day, 0, 0, 0, 0, time.UTC)
			if mon < 1 || mon > 12 || d.Day() != day {
				title = append(title, w)
				continue
			}
			if m[3] == "" && d.After(today) { // tanpa tahun & di masa depan → tahun lalu
				d = d.AddDate(-1, 0, 0)
			}
			r.Date = d
			r.Tokens = append(r.Tokens, Token{w, "date", true})
		case reISO.MatchString(w):
			if d, err := time.Parse("2006-01-02", w); err == nil {
				r.Date = d
				r.Tokens = append(r.Tokens, Token{w, "date", true})
			} else {
				title = append(title, w)
			}
		default:
			title = append(title, w)
		}
	}

	r.Title = strings.TrimSpace(strings.Join(title, " "))
	if r.Title == "" {
		r.Warnings = append(r.Warnings, "judul kegiatan kosong")
	}
	if !categorySet {
		name := guessCategory(r.Title)
		if c, ok := match(name, categories); ok {
			r.CategoryID, r.Category = c.ID, c.Name
			if name == "Lainnya" {
				r.Warnings = append(r.Warnings, "kategori tidak disebut, dipakai Lainnya (tambahkan @kategori)")
			}
		}
	}
	if r.StartTime != "" && r.DurationMin == nil {
		s, _ := time.Parse("15:04", r.StartTime)
		e, _ := time.Parse("15:04", r.EndTime)
		if mins := int(e.Sub(s).Minutes()); mins > 0 {
			r.DurationMin = &mins
		} else {
			r.Warnings = append(r.Warnings, "jam selesai sebelum jam mulai")
		}
	}
	return r
}

func isWeekday(w string) bool {
	_, ok := weekdays[strings.TrimRight(w, ",")]
	return ok
}

// lastWeekday: hari tersebut yang paling dekat ke belakang (hari ini dihitung).
func lastWeekday(today time.Time, wd time.Weekday) time.Time {
	diff := (int(today.Weekday()) - int(wd) + 7) % 7
	return today.AddDate(0, 0, -diff)
}

func guessCategory(title string) string {
	t := " " + strings.ToLower(title) + " "
	for _, g := range guessWords {
		for _, w := range g.words {
			if strings.Contains(t, " "+w+" ") || strings.Contains(t, " "+w+",") {
				return g.category
			}
		}
	}
	return "Lainnya"
}
