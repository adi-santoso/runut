.PHONY: dev dev-api dev-web gen build install test

# Server Go di :7777, Vite di :5173 (proxy /api ke :7777). Buka http://localhost:5173
dev:
	@$(MAKE) -j2 dev-api dev-web

dev-api:
	CATATANKU_PORT=7778 go run ./cmd/catatanku serve

dev-web:
	cd web && npx vite

# Kode turunan: query sqlc, server dari OpenAPI, tipe TypeScript
gen:
	sqlc generate
	cd internal/api && go tool oapi-codegen -config oapi.yaml ../../api/openapi.yaml
	cd web && npm run gen:api

build:
	cd web && npm run build && touch dist/.gitkeep
	go build -o bin/catatanku ./cmd/catatanku

# Build lalu pasang/perbarui layanan launchd
install: build
	./bin/catatanku install

test:
	go test ./...
