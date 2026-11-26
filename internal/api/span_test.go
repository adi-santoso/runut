package api

import (
	"testing"
	"time"
)

func d(s string) time.Time {
	t, _ := time.Parse("2006-01-02", s)
	return t
}

func TestSpanDays(t *testing.T) {
	// Kamis 20 Nov → Selasa 25 Nov; progres di Sabtu 22 Nov.
	a := Activity{Date: date(d("2025-11-20")), SpanEnd: date(d("2025-11-25")),
		Progress: []ActivityProgress{{Date: date(d("2025-11-22"))}}}
	var got []string
	for _, x := range spanDays(a, d("2025-11-01"), d("2025-11-30")) {
		got = append(got, x.Format("02"))
	}
	want := "[20 21 22 24 25]" // Minggu 23 dilewati, Sabtu 22 tampil karena ada progres
	if s := fmtSlice(got); s != want {
		t.Fatalf("got %s want %s", s, want)
	}
	// Dipotong periode.
	if n := len(spanDays(a, d("2025-11-24"), d("2025-11-24"))); n != 1 {
		t.Fatalf("periode 1 hari: got %d", n)
	}
}

func TestSpanLabel(t *testing.T) {
	a := Activity{Date: date(d("2025-11-24")), SpanEnd: date(d("2025-11-26")), SpanDays: 3, Status: Done}
	if got := spanLabel(a); got != "3 hari (24–26 Nov)" {
		t.Fatalf("got %q", got)
	}
	a.Status = InProgress
	if got := spanLabel(a); got != "berjalan 3 hari (sejak 24 Nov)" {
		t.Fatalf("got %q", got)
	}
	a.SpanEnd = a.Date
	if got := spanLabel(a); got != "" {
		t.Fatalf("satu hari: got %q", got)
	}
}

func fmtSlice(s []string) string {
	out := "["
	for i, x := range s {
		if i > 0 {
			out += " "
		}
		out += x
	}
	return out + "]"
}
