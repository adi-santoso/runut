package config

import (
	"os"
	"path/filepath"
	"time"
)

const Version = "0.1.0"

type Config struct {
	Addr        string // alamat HTTP, hanya localhost
	DatabaseURL string
	BackupDir   string
	UploadDir   string
	Location    *time.Location
	// Scheduler menjalankan pekerjaan berkala (backup, sync GitHub, antrean PR, pengingat, sampah).
	// Dimatikan di mode dev (CATATANKU_SCHEDULER=off) supaya salinan database tidak sync ke GitHub dan
	// tidak mengirim notifikasi ganda.
	Scheduler bool
}

func Load() (Config, error) {
	home, _ := os.UserHomeDir()
	loc, err := time.LoadLocation(env("CATATANKU_TZ", "Asia/Jakarta"))
	if err != nil {
		return Config{}, err
	}
	return Config{
		Addr:        "127.0.0.1:" + env("CATATANKU_PORT", "7777"),
		DatabaseURL: env("DATABASE_URL", "postgres:///catatanku?host=/tmp"),
		BackupDir:   env("CATATANKU_BACKUP_DIR", filepath.Join(home, "Konnco", "catatanku", "backup")),
		UploadDir:   env("CATATANKU_UPLOAD_DIR", filepath.Join(home, "Konnco", "catatanku", "uploads")),
		Location:    loc,
		Scheduler:   env("CATATANKU_SCHEDULER", "on") != "off",
	}, nil
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
