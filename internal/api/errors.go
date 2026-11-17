package api

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// httpError adalah error yang sudah tahu status HTTP-nya.
type httpError struct {
	status int
	title  string
	detail string
}

func (e *httpError) Error() string { return e.title + ": " + e.detail }

func badRequest(detail string) error {
	return &httpError{status: http.StatusBadRequest, title: "Permintaan tidak valid", detail: detail}
}

// NotFound dipakai untuk rute API yang tidak terdaftar.
func NotFound(detail string) error {
	return &httpError{status: http.StatusNotFound, title: "Tidak ditemukan", detail: detail}
}

// problemFor memetakan error apa pun ke respons RFC 7807.
func problemFor(err error) Problem {
	var he *httpError
	var pe *pgconn.PgError
	switch {
	case errors.As(err, &he):
		return Problem{Status: he.status, Title: he.title, Detail: &he.detail}
	case errors.Is(err, pgx.ErrNoRows):
		return Problem{Status: http.StatusNotFound, Title: "Data tidak ditemukan"}
	case errors.As(err, &pe):
		d := pe.Message
		if pe.Detail != "" {
			d += " — " + pe.Detail
		}
		switch pe.Code {
		case "22P02", "22007", "22008":
			return Problem{Status: http.StatusBadRequest, Title: "Nilai tidak valid", Detail: &d}
		case "23505":
			return Problem{Status: http.StatusConflict, Title: "Data sudah ada", Detail: &d}
		case "23503":
			return Problem{Status: http.StatusUnprocessableEntity, Title: "Data acuan tidak ditemukan", Detail: &d}
		case "23514", "23P01":
			return Problem{Status: http.StatusUnprocessableEntity, Title: "Data melanggar aturan", Detail: &d}
		}
	}
	d := err.Error()
	return Problem{Status: http.StatusInternalServerError, Title: "Kesalahan server", Detail: &d}
}

func writeProblem(w http.ResponseWriter, p Problem) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(p.Status)
	_ = json.NewEncoder(w).Encode(p)
}

// RequestErrorHandler dipakai untuk error parsing request (body/parameter salah).
func RequestErrorHandler(w http.ResponseWriter, _ *http.Request, err error) {
	d := err.Error()
	writeProblem(w, Problem{Status: http.StatusBadRequest, Title: "Permintaan tidak valid", Detail: &d})
}

// ResponseErrorHandler dipakai untuk error dari handler.
func ResponseErrorHandler(w http.ResponseWriter, r *http.Request, err error) {
	p := problemFor(err)
	if p.Status >= 500 {
		slog.Error("handler gagal", "path", r.URL.Path, "err", err)
	}
	writeProblem(w, p)
}
