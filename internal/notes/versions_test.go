package notes

import (
	"reflect"
	"testing"
	"time"
)

func TestSnapshotReason(t *testing.T) {
	now := time.Date(2026, 12, 12, 9, 0, 0, 0, time.UTC)
	for _, test := range []struct {
		name                string
		previous            time.Time
		changed, api, force bool
		want                string
	}{
		{"awal", time.Time{}, true, false, false, VersionAuto},
		{"terlalu dekat", now.Add(-9 * time.Minute), true, false, false, ""},
		{"sudah sepuluh menit", now.Add(-10 * time.Minute), true, false, false, VersionAuto},
		{"tulisan eksternal", now, true, true, false, VersionBeforeAPI},
		{"timpa", now, true, true, true, VersionBeforeOverwrite},
		{"tanpa perubahan isi", time.Time{}, false, false, false, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			if got := SnapshotReason(now, test.previous, test.changed, test.api, test.force); got != test.want {
				t.Fatalf("alasan = %q, mau %q", got, test.want)
			}
		})
	}
}

func TestExpiredVersions(t *testing.T) {
	loc := time.FixedZone("WIB", 7*60*60)
	now := time.Date(2026, 12, 12, 13, 0, 0, 0, loc)
	versions := make([]SnapshotDate, 0, 33)
	for index := range 25 {
		versions = append(versions, SnapshotDate{int64(index + 1), 1, now.Add(-time.Duration(index) * time.Hour)})
	}
	versions = append(versions,
		SnapshotDate{26, 1, now.AddDate(0, 0, -8)},
		SnapshotDate{27, 1, now.AddDate(0, 0, -8).Add(-time.Hour)},
		SnapshotDate{28, 1, now.AddDate(0, 0, -19)},
		SnapshotDate{29, 1, now.AddDate(0, 0, -182)},
		SnapshotDate{30, 2, now.AddDate(0, 0, -230)},
	)
	if got, want := ExpiredVersions(versions, now, loc), []int64{27, 29}; !reflect.DeepEqual(got, want) {
		t.Fatalf("versi dihapus %v, mau %v", got, want)
	}
}
