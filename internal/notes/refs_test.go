package notes

import "testing"

func TestParseRefs(t *testing.T) {
	got := ParseRefs("[@PR](catatanku://pull_request/12) [@PR](catatanku://pull_request/12) [x](catatanku://note/nope) [x](catatanku://unknown/3) [x](catatanku://activity/0) [x](catatanku://person/7)")
	want := []Ref{{Kind: "pull_request", ID: 12}, {Kind: "person", ID: 7}}
	if len(got) != len(want) {
		t.Fatalf("ParseRefs() = %#v, want %#v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("ParseRefs()[%d] = %#v, want %#v", i, got[i], want[i])
		}
	}
}
