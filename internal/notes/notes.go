// Package notes berisi fungsi murni untuk fitur Catatan: konversi Markdown → teks polos, potongan ringkas,
// penentu posisi di antara saudara, dan pemeriksa siklus pohon.
package notes

import (
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var idMonths = []string{"Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"}
var idWeekdays = []string{"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"}

// TemplateVariables mengganti variabel tanggal dengan kalender WIB.
func TemplateVariables(value string, day time.Time, sprint, parent string) string {
	day = day.UTC()
	short := fmt.Sprintf("%d %s %d", day.Day(), idMonths[int(day.Month())-1][:3], day.Year())
	long := fmt.Sprintf("%s, %d %s %d", idWeekdays[int(day.Weekday())], day.Day(), idMonths[int(day.Month())-1], day.Year())
	for _, pair := range [][2]string{{"{{tanggal}}", long}, {"{{tanggal_pendek}}", short}, {"{{sprint}}", sprint}, {"{{judul_induk}}", parent}} {
		value = strings.ReplaceAll(value, pair[0], pair[1])
	}
	return value
}

var (
	reImage      = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`)
	reLink       = regexp.MustCompile(`\[([^\]]*)\]\([^)]*\)`)
	reHeading    = regexp.MustCompile(`^#{1,6}\s+`)
	reListMarker = regexp.MustCompile(`^(?:[-*+]|\d+[.)])\s+`)
	reCheckbox   = regexp.MustCompile(`^\[[ xX]\]\s*`)
	reRule       = regexp.MustCompile(`^(?:-{3,}|\*{3,}|_{3,})$`)
	reTableSep   = regexp.MustCompile(`^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?$`)
	reBold       = regexp.MustCompile(`\*\*(.+?)\*\*`)
	reBoldUnder  = regexp.MustCompile(`(^|[^\w])__(.+?)__($|[^\w])`)
	reItalic     = regexp.MustCompile(`\*([^*\s](?:[^*]*[^*\s])?)\*`)
	reItalicUnd  = regexp.MustCompile(`(^|[^\w])_([^_\s](?:[^_]*[^_\s])?)_($|[^\w])`)
	reStrike     = regexp.MustCompile(`~~(.+?)~~`)
	reSpaces     = regexp.MustCompile(`[ \t]+`)
)

// MarkdownToText membuang sintaks Markdown dan menyisakan teks polos untuk pencarian & potongan ringkas.
// Gambar dihapus, `[teks](url)` jadi `teks`, blok kode dipertahankan isinya. Baris dipisah "\n", spasi dirapikan.
func MarkdownToText(md string) string {
	md = strings.ReplaceAll(md, "\r\n", "\n")
	var out []string
	inFence := false
	for _, raw := range strings.Split(md, "\n") {
		line := strings.TrimSpace(raw)
		if strings.HasPrefix(line, "```") || strings.HasPrefix(line, "~~~") {
			inFence = !inFence
			continue
		}
		if inFence {
			if line = reSpaces.ReplaceAllString(line, " "); line != "" {
				out = append(out, line)
			}
			continue
		}
		line = stripBlockSyntax(line)
		line = stripInline(line)
		line = strings.TrimSpace(reSpaces.ReplaceAllString(line, " "))
		if line != "" {
			out = append(out, line)
		}
	}
	return strings.Join(out, "\n")
}

func stripBlockSyntax(line string) string {
	if reRule.MatchString(line) || (strings.Contains(line, "|") && strings.Contains(line, "-") && reTableSep.MatchString(line)) {
		return ""
	}
	for strings.HasPrefix(line, ">") {
		line = strings.TrimSpace(strings.TrimPrefix(line, ">"))
	}
	line = reHeading.ReplaceAllString(line, "")
	if m := reListMarker.FindString(line); m != "" {
		line = reCheckbox.ReplaceAllString(strings.TrimSpace(line[len(m):]), "")
	}
	if strings.HasPrefix(line, "|") || strings.HasSuffix(line, "|") {
		line = strings.ReplaceAll(line, "|", " ")
	}
	return line
}

func stripInline(s string) string {
	s = reImage.ReplaceAllString(s, "")
	s = reLink.ReplaceAllString(s, "$1")
	s = reBold.ReplaceAllString(s, "$1")
	s = reBoldUnder.ReplaceAllString(s, "$1$2$3")
	s = reItalic.ReplaceAllString(s, "$1")
	s = reItalicUnd.ReplaceAllString(s, "$1$2$3")
	s = reStrike.ReplaceAllString(s, "$1")
	return strings.ReplaceAll(s, "`", "")
}

// Snippet mengambil awal teks sepanjang paling banyak n karakter (rune), dipotong di batas kata; bila terpotong
// diakhiri "…" (sudah termasuk dalam n). Spasi/baris baru dirapikan jadi satu spasi.
func Snippet(text string, n int) string {
	t := strings.Join(strings.Fields(text), " ")
	if n <= 0 {
		return ""
	}
	if utf8.RuneCountInString(t) <= n {
		return t
	}
	runes := []rune(t)
	keep := n - 1 // sisakan tempat untuk "…"
	cut := keep
	if runes[keep] != ' ' { // jatuh di tengah kata → mundur ke spasi terakhir
		for i := keep - 1; i > 0; i-- {
			if runes[i] == ' ' {
				cut = i
				break
			}
		}
	}
	return strings.TrimRight(string(runes[:cut]), " ,.;:-") + "…"
}

// MinGap: jarak posisi terkecil yang masih dianggap cukup; di bawahnya saudara dinomori ulang.
const MinGap = 1e-9

// PositionAt menentukan posisi untuk catatan yang disisipkan di indeks `index` (0..len) di antara saudara
// ber-posisi `siblings` (urut naik, tanpa catatan yang sedang dipindah). needRenumber=true bila jarak
// tetangga < MinGap: panggil Renumbered, simpan, lalu hitung ulang.
func PositionAt(siblings []float64, index int) (pos float64, needRenumber bool) {
	index = max(0, min(index, len(siblings)))
	switch {
	case len(siblings) == 0:
		return 1, false
	case index == 0:
		return siblings[0] - 1, false
	case index == len(siblings):
		return siblings[len(siblings)-1] + 1, false
	}
	before, after := siblings[index-1], siblings[index]
	if after-before < MinGap {
		return 0, true
	}
	return (before + after) / 2, false
}

// Renumbered memberi posisi 1, 2, 3, … untuk n saudara.
func Renumbered(n int) []float64 {
	out := make([]float64, n)
	for i := range out {
		out[i] = float64(i + 1)
	}
	return out
}

// CreatesCycle melaporkan apakah memindahkan `id` menjadi anak `newParent` membuat siklus
// (newParent sama dengan id atau salah satu turunannya). parentOf memetakan id → id induk (akar tidak ada di map).
func CreatesCycle(parentOf map[int64]int64, id, newParent int64) bool {
	seen := map[int64]bool{}
	for cur, ok := newParent, true; ok && !seen[cur]; cur, ok = parentOf[cur] {
		if cur == id {
			return true
		}
		seen[cur] = true
	}
	return false
}
