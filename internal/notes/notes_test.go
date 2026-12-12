package notes

import (
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestTemplateVariables(t *testing.T) {
	day := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	got := TemplateVariables("{{tanggal}} | {{tanggal_pendek}} | {{sprint}} | {{judul_induk}}", day, "Sprint 13", "Weekly")
	want := "Selasa, 1 Desember 2026 | 1 Des 2026 | Sprint 13 | Weekly"
	if got != want {
		t.Fatalf("TemplateVariables() = %q, want %q", got, want)
	}
}

func TestMarkdownToText(t *testing.T) {
	cases := []struct{ name, in, want string }{
		{"heading", "# Judul besar\n\n## Sub", "Judul besar\nSub"},
		{"daftar", "- satu\n* dua\n+ tiga\n1. empat\n2) lima", "satu\ndua\ntiga\nempat\nlima"},
		{"checkbox", "- [ ] belum\n- [x] sudah\n- [X] juga", "belum\nsudah\njuga"},
		{"tebal miring kode", "ini **tebal** dan _miring_ serta `kode` dan *bintang* ~~coret~~", "ini tebal dan miring serta kode dan bintang coret"},
		{"snake_case aman", "pakai nama_variabel_ini dan __init__ biasa", "pakai nama_variabel_ini dan init biasa"},
		{"tautan", "lihat [dokumen kami](https://x.test/a_b) ya", "lihat dokumen kami ya"},
		{"gambar dihapus", "sebelum ![alt](http://x/y.png) sesudah\n![](a.png)", "sebelum sesudah"},
		{"blok kode", "teks\n```go\nfunc  main() {}\n# bukan heading\n```\nakhir", "teks\nfunc main() {}\n# bukan heading\nakhir"},
		{"kutipan", "> kutipan\n>> bersarang", "kutipan\nbersarang"},
		{"garis & tabel", "a\n---\n| k | v |\n|---|---|\n| x | y |", "a\nk v\nx y"},
		{"spasi", "  banyak     spasi\t\ttab  \r\n\r\n\r\nbaris", "banyak spasi tab\nbaris"},
		{"kosong", "", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := MarkdownToText(c.in); got != c.want {
				t.Fatalf("\ndapat: %q\nmau:   %q", got, c.want)
			}
		})
	}
}

func TestSnippet(t *testing.T) {
	if got := Snippet("pendek  saja\nya", 140); got != "pendek saja ya" {
		t.Fatalf("dapat %q", got)
	}
	long := strings.Repeat("kata ", 60)
	got := Snippet(long, 140)
	if n := utf8.RuneCountInString(got); n > 140 || !strings.HasSuffix(got, "…") {
		t.Fatalf("panjang %d, %q", n, got)
	}
	for _, w := range strings.Fields(strings.TrimSuffix(got, "…")) {
		if w != "kata" {
			t.Fatalf("terpotong di tengah kata: %q", got)
		}
	}
	if got := Snippet("abcdefghij klmnop", 8); got != "abcdefg…" { // satu kata panjang: potong keras
		t.Fatalf("dapat %q", got)
	}
	if got := Snippet("satu dua tiga empat", 12); got != "satu dua…" {
		t.Fatalf("dapat %q", got)
	}
	if got := Snippet("héllo wörld ünï", 9); utf8.RuneCountInString(got) > 9 {
		t.Fatalf("rune: %q", got)
	}
	if got := Snippet("x", 0); got != "" {
		t.Fatal(got)
	}
	if got := Snippet("tepat", 5); got != "tepat" {
		t.Fatal(got)
	}
}

func TestPositionAt(t *testing.T) {
	cases := []struct {
		sib   []float64
		idx   int
		want  float64
		renum bool
	}{
		{nil, 0, 1, false},
		{[]float64{1, 2, 3}, 3, 4, false},
		{[]float64{1, 2, 3}, 0, 0, false},
		{[]float64{1, 2, 3}, 1, 1.5, false},
		{[]float64{1, 1 + 1e-10}, 1, 0, true},
		{[]float64{1, 2}, 99, 3, false},
		{[]float64{1, 2}, -5, 0, false},
	}
	for i, c := range cases {
		got, renum := PositionAt(c.sib, c.idx)
		if renum != c.renum || (!renum && got != c.want) {
			t.Errorf("kasus %d: dapat (%v, %v), mau (%v, %v)", i, got, renum, c.want, c.renum)
		}
	}
	r := Renumbered(3)
	if len(r) != 3 || r[0] != 1 || r[2] != 3 {
		t.Fatalf("%v", r)
	}
	if p, renum := PositionAt(r, 2); renum || p != 2.5 {
		t.Fatalf("%v %v", p, renum)
	}
}

func TestCreatesCycle(t *testing.T) {
	// 1 → 2 → 3, 4 akar
	parent := map[int64]int64{2: 1, 3: 2}
	cases := []struct {
		id, np int64
		want   bool
	}{
		{1, 1, true}, {1, 3, true}, {1, 2, true}, {2, 3, true},
		{3, 1, false}, {3, 4, false}, {4, 3, false}, {2, 4, false}, {1, 4, false},
	}
	for _, c := range cases {
		if got := CreatesCycle(parent, c.id, c.np); got != c.want {
			t.Errorf("pindah %d ke %d: dapat %v", c.id, c.np, got)
		}
	}
	// data rusak (siklus lama) tidak boleh membuat loop tak hingga
	if CreatesCycle(map[int64]int64{5: 6, 6: 5}, 9, 5) {
		t.Fatal("seharusnya false")
	}
}
