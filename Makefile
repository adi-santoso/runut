.PHONY: dev dev-api dev-web dev-setup dev-db dev-db-reset dev-db-drop gen build install test

# Pengaturan per worktree (dibuat `make dev-setup`). Tanpa file ini: DB catatanku_dev, API :7778, web :5173.
-include .dev/env
DEV_DB   ?= catatanku_dev
API_PORT ?= 7778
WEB_PORT ?= 5173

# Mode dev TIDAK PERNAH memakai database asli `catatanku`: selalu salinan $(DEV_DB) (+ $(DEV_DB)_test untuk tes),
# scheduler mati, backup/upload ditulis di .dev/ worktree ini.
DEV_ENV = DATABASE_URL='postgres:///$(DEV_DB)?host=/tmp' CATATANKU_SCHEDULER=off \
	CATATANKU_BACKUP_DIR='$(CURDIR)/.dev/backup' CATATANKU_UPLOAD_DIR='$(CURDIR)/.dev/uploads'

# Server Go di :$(API_PORT), Vite di :$(WEB_PORT) (proxy /api ke API). Buka http://localhost:$(WEB_PORT)
dev:
	@$(MAKE) -j2 dev-api dev-web

dev-api: _need-dev-db
	$(DEV_ENV) CATATANKU_PORT=$(API_PORT) go run ./cmd/runut serve

dev-web:
	cd web && CATATANKU_API_PORT=$(API_PORT) CATATANKU_WEB_PORT=$(WEB_PORT) npx vite

# Siapkan worktree untuk satu agen/tahap: make dev-setup NAMA=1a API_PORT=7781 WEB_PORT=5181
dev-setup:
	@test -n "$(NAMA)" || { echo "pakai: make dev-setup NAMA=<tahap> [API_PORT=…] [WEB_PORT=…]"; exit 2; }
	@mkdir -p .dev
	@printf 'DEV_DB = catatanku_dev_%s\nAPI_PORT = %s\nWEB_PORT = %s\n' "$(NAMA)" "$(API_PORT)" "$(WEB_PORT)" > .dev/env
	scripts/dev-db.sh create catatanku_dev_$(NAMA)
	@test -d web/node_modules || (cd web && npm ci)
	@echo "siap: DB catatanku_dev_$(NAMA), API :$(API_PORT), web http://localhost:$(WEB_PORT)"

dev-db:
	scripts/dev-db.sh create $(DEV_DB)
dev-db-reset:
	scripts/dev-db.sh reset $(DEV_DB)
dev-db-drop:
	scripts/dev-db.sh drop $(DEV_DB)

_need-dev-db:
	@psql -h /tmp -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$(DEV_DB)'" | grep -q 1 || \
		{ echo "database $(DEV_DB) belum ada — jalankan: make dev-db (atau make dev-setup NAMA=…)"; exit 2; }

# Kode turunan: query sqlc, server dari OpenAPI, tipe TypeScript
gen:
	sqlc generate
	cd internal/api && go tool oapi-codegen -config oapi.yaml ../../api/openapi.yaml
	cd web && npm run gen:api

build:
	cd web && npm run build && touch dist/.gitkeep
	go build -o bin/runut ./cmd/runut
	ln -sf runut bin/catatanku

# Build lalu pasang/perbarui layanan launchd (memakai database asli — hanya setelah review & merge ke main)
install: build
	./bin/runut install

# Tes Go memakai $(DEV_DB)_test (bukan catatanku_test bersama), supaya worktree paralel tidak saling ganggu.
test: _need-dev-db
	TEST_DATABASE_URL='postgres:///$(DEV_DB)_test?host=/tmp' go test ./...
