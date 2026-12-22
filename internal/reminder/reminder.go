// Package reminder mengirim pengingat sore lewat notifikasi macOS.
package reminder

import (
	"context"
	"encoding/json"
	"errors"
	"os/exec"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5"
)

type Setting struct {
	Enabled bool   `json:"enabled"`
	Time    string `json:"time"`
}

var Default = Setting{Enabled: true, Time: "16:30"}

func Load(ctx context.Context, q *store.Queries) (Setting, error) {
	raw, err := q.GetSetting(ctx, "reminder")
	if errors.Is(err, pgx.ErrNoRows) {
		return Default, nil
	}
	if err != nil {
		return Default, err
	}
	s := Default
	if err := json.Unmarshal(raw, &s); err != nil {
		return Default, err
	}
	return s, nil
}

func Save(ctx context.Context, q *store.Queries, s Setting) error {
	raw, _ := json.Marshal(s)
	return q.SetSetting(ctx, store.SetSettingParams{Key: "reminder", Value: raw})
}

// Notify menampilkan notifikasi; klik membuka `openURL` (perlu terminal-notifier,
// bila tidak ada memakai osascript tanpa aksi klik).
func Notify(ctx context.Context, title, message, openURL string) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	for _, bin := range []string{"terminal-notifier", "/opt/homebrew/bin/terminal-notifier", "/usr/local/bin/terminal-notifier"} {
		if path, err := exec.LookPath(bin); err == nil {
			err = exec.CommandContext(ctx, path, "-title", title, "-message", message, "-open", openURL,
				"-group", "runut-pengingat", "-sound", "default").Run()
			if err == nil {
				return nil
			}
			// Exit 3 = izin notifikasi belum diberikan di System Settings; pakai osascript saja.
			break
		}
	}
	esc := func(s string) string { return strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(s) }
	script := `display notification "` + esc(message) + `" with title "` + esc(title) + `" sound name "default"`
	return exec.CommandContext(ctx, "osascript", "-e", script).Run()
}
