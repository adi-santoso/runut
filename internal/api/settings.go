package api

import (
	"context"
	"regexp"

	"github.com/adi-santoso/runut/internal/reminder"
)

var hhmm = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

func (s *Server) GetReminder(ctx context.Context, _ GetReminderRequestObject) (GetReminderResponseObject, error) {
	set, err := reminder.Load(ctx, s.q())
	if err != nil {
		return nil, err
	}
	return GetReminder200JSONResponse{Enabled: set.Enabled, Time: set.Time}, nil
}

func (s *Server) UpdateReminder(ctx context.Context, r UpdateReminderRequestObject) (UpdateReminderResponseObject, error) {
	if !hhmm.MatchString(r.Body.Time) {
		return nil, badRequest("jam harus HH:MM, mis. 16:30")
	}
	set := reminder.Setting{Enabled: r.Body.Enabled, Time: r.Body.Time}
	if err := reminder.Save(ctx, s.q(), set); err != nil {
		return nil, err
	}
	return UpdateReminder200JSONResponse{Enabled: set.Enabled, Time: set.Time}, nil
}

func (s *Server) TestReminder(ctx context.Context, _ TestReminderRequestObject) (TestReminderResponseObject, error) {
	if err := reminder.Notify(ctx, "Runut", "Contoh pengingat — klik untuk membuka catat cepat.", s.AppURL+"/?catat=1"); err != nil {
		return nil, err
	}
	return TestReminder204Response{}, nil
}
