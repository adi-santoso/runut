package backup

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestHasTodayAcrossRename(t *testing.T) {
	now := time.Date(2026, 12, 12, 9, 0, 0, 0, time.UTC)
	for name, want := range map[string]bool{
		"catatanku-20261212-030000-harian.dump": true,
		"runut-20261212-030000-harian.dump":     true,
		"runut-20261212-030000-manual.dump":     false,
		"catatanku-20261211-030000-harian.dump": false,
	} {
		t.Run(name, func(t *testing.T) {
			s := Service{Dir: t.TempDir()}
			if err := os.WriteFile(filepath.Join(s.Dir, name), nil, 0600); err != nil {
				t.Fatal(err)
			}
			if s.HasToday(now) != want {
				t.Errorf("HasToday() untuk %s seharusnya %v", name, want)
			}
		})
	}
}
