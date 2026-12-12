package notes

import "time"

const (
	VersionAuto            = "auto"
	VersionBeforeAPI       = "sebelum_api"
	VersionBeforeRestore   = "sebelum_pulih"
	VersionBeforeOverwrite = "sebelum_timpa"
)

// SnapshotReason memilih alasan untuk keadaan catatan sebelum isi atau judul diganti.
func SnapshotReason(now, previous time.Time, changed, apiWrite, overwrite bool) string {
	switch {
	case overwrite:
		return VersionBeforeOverwrite
	case changed && apiWrite:
		return VersionBeforeAPI
	case changed && (previous.IsZero() || now.Sub(previous) >= 10*time.Minute):
		return VersionAuto
	default:
		return ""
	}
}

type SnapshotDate struct {
	ID, NoteID int64
	CreatedAt  time.Time
}

// ExpiredVersions menerima urutan per catatan dari yang terbaru.
func ExpiredVersions(ordered []SnapshotDate, now time.Time, loc *time.Location) []int64 {
	recent := now.AddDate(0, 0, -7)
	oldest := now.AddDate(0, 0, -180)
	var result []int64
	var noteID int64
	var count int
	var previousDay string
	for _, snapshot := range ordered {
		if snapshot.NoteID != noteID {
			noteID, count, previousDay = snapshot.NoteID, 0, ""
		}
		count++
		day := snapshot.CreatedAt.In(loc).Format(time.DateOnly)
		if count > 20 && (snapshot.CreatedAt.Before(oldest) ||
			(snapshot.CreatedAt.Before(recent) && day == previousDay)) {
			result = append(result, snapshot.ID)
		}
		previousDay = day
	}
	return result
}
