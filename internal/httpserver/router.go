package httpserver

import (
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/api"
	"github.com/adi-santoso/runut/internal/uploads"
	"github.com/adi-santoso/runut/web"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

// New merangkai router: /api/v1 (kontrak OpenAPI), /api/docs, dan SPA React.
func New(srv *api.Server) (http.Handler, error) {
	r := chi.NewRouter()
	r.Use(middleware.Recoverer, requestLog, capUploadBody)

	api.HandlerWithOptions(
		api.NewStrictHandlerWithOptions(srv, nil, api.StrictHTTPServerOptions{
			RequestErrorHandlerFunc:  api.RequestErrorHandler,
			ResponseErrorHandlerFunc: api.ResponseErrorHandler,
		}),
		api.ChiServerOptions{BaseURL: "/api/v1", BaseRouter: r, ErrorHandlerFunc: api.RequestErrorHandler},
	)

	spec, err := api.GetSwagger()
	if err != nil {
		return nil, err
	}
	specJSON, err := json.Marshal(spec)
	if err != nil {
		return nil, err
	}
	r.Get("/api/openapi.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write(specJSON)
	})
	r.Get("/api/docs", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(docsHTML))
	})
	r.HandleFunc("/api/*", func(w http.ResponseWriter, r *http.Request) {
		api.ResponseErrorHandler(w, r, api.NotFound("endpoint tidak ada: "+r.URL.Path))
	})

	dist, err := fs.Sub(web.Dist, "dist")
	if err != nil {
		return nil, err
	}
	r.Handle("/*", spa(dist))
	return r, nil
}

// spa melayani file statis; rute lain dijawab index.html agar React Router yang menangani.
func spa(dist fs.FS) http.Handler {
	files := http.FileServer(http.FS(dist))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/")
		if path != "" {
			if _, err := fs.Stat(dist, path); err == nil {
				if strings.HasPrefix(path, "assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				files.ServeHTTP(w, r)
				return
			}
		}
		index, err := fs.ReadFile(dist, "index.html")
		if err != nil {
			http.Error(w, "Frontend belum di-build. Jalankan: make build", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(index)
	})
}

// Batasi seluruh multipart sebelum pembungkus strict membuka reader.
func capUploadBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/api/v1/uploads" {
			if r.ContentLength > uploads.MaxRequestSize {
				w.Header().Set("Content-Type", "application/problem+json")
				w.WriteHeader(http.StatusRequestEntityTooLarge)
				_ = json.NewEncoder(w).Encode(api.Problem{Status: http.StatusRequestEntityTooLarge, Title: "Unggahan terlalu besar"})
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, uploads.MaxRequestSize)
		}
		next.ServeHTTP(w, r)
	})
}

func requestLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		if strings.HasPrefix(r.URL.Path, "/api/") {
			slog.Info("http", "method", r.Method, "path", r.URL.Path, "status", ww.Status(), "ms", time.Since(start).Milliseconds())
		}
	})
}

const docsHTML = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>Runut API</title>
<link rel="icon" type="image/png" href="/runut-icon.png">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><style>body{background:#fff;margin:0}</style>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url: '/api/openapi.json', dom_id: '#ui', deepLinking: true});</script>
</body></html>`
