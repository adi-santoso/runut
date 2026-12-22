// Perintah Runut: server lokal log kerja tech lead.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/adi-santoso/runut/internal/api"
	"github.com/adi-santoso/runut/internal/backup"
	"github.com/adi-santoso/runut/internal/config"
	"github.com/adi-santoso/runut/internal/httpserver"
	"github.com/adi-santoso/runut/internal/importer"
	"github.com/adi-santoso/runut/internal/prqueue"
	"github.com/adi-santoso/runut/internal/prsync"
	"github.com/adi-santoso/runut/internal/scheduler"
	"github.com/adi-santoso/runut/internal/sprint"
	"github.com/adi-santoso/runut/internal/store"

	"github.com/jackc/pgx/v5/pgxpool"
)

const usage = `Runut — log kerja tech lead

Pemakaian:
  runut serve                     jalankan server (default)
  runut migrate                   jalankan migrasi database
  runut import-xlsx <file> [--dry-run] [--force]
                                  impor data dari tracker Excel lama
  runut backup                    buat backup database sekarang
  runut install                   pasang sebagai layanan launchd (jalan otomatis saat login)
  runut uninstall                 lepas layanan launchd
  runut status                    cek layanan & server
  runut open                      buka di browser
  runut version
`

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))
	cfg, err := config.Load()
	if err != nil {
		fatal(err)
	}
	cmd := "serve"
	args := os.Args[1:]
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	switch cmd {
	case "serve":
		err = serve(ctx, cfg)
	case "migrate":
		var pool *pgxpool.Pool
		if pool, err = connect(ctx, cfg, 0); err == nil {
			defer pool.Close()
			err = store.Migrate(ctx, pool)
		}
	case "import-xlsx":
		err = importXLSX(ctx, cfg, args)
	case "backup":
		var f backup.File
		f, err = backups(cfg).Create(ctx, "manual")
		if err == nil {
			fmt.Printf("Backup dibuat: %s (%d KB)\n", f.Path, f.SizeBytes/1024)
		}
	case "install":
		err = install(cfg)
	case "uninstall":
		err = uninstall()
	case "status":
		err = status(cfg)
	case "open":
		err = exec.Command("open", "http://localhost"+cfg.Addr[len("127.0.0.1"):]).Run()
	case "version":
		fmt.Println(config.Version)
	case "help", "-h", "--help":
		fmt.Print(usage)
	default:
		fmt.Print(usage)
		os.Exit(2)
	}
	if err != nil {
		fatal(err)
	}
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "error:", err)
	os.Exit(1)
}

func backups(cfg config.Config) *backup.Service {
	return &backup.Service{Dir: cfg.BackupDir, UploadDir: cfg.UploadDir, DatabaseURL: cfg.DatabaseURL, KeepDays: 30}
}

// connect membuka koneksi; saat login, PostgreSQL bisa belum siap, jadi dicoba ulang sampai wait habis.
func connect(ctx context.Context, cfg config.Config, wait time.Duration) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	deadline := time.Now().Add(wait)
	for {
		err = pool.Ping(ctx)
		if err == nil {
			return pool, nil
		}
		if time.Now().After(deadline) {
			pool.Close()
			return nil, fmt.Errorf("tidak bisa terhubung ke PostgreSQL (%s): %w", cfg.DatabaseURL, err)
		}
		slog.Warn("menunggu PostgreSQL", "err", err)
		select {
		case <-ctx.Done():
			pool.Close()
			return nil, ctx.Err()
		case <-time.After(3 * time.Second):
		}
	}
}

func serve(ctx context.Context, cfg config.Config) error {
	pool, err := connect(ctx, cfg, 2*time.Minute)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := store.Migrate(ctx, pool); err != nil {
		return err
	}
	sprints := &sprint.Service{Pool: pool, Loc: cfg.Location}
	bk := backups(cfg)
	syncer := &prsync.Service{Pool: pool, Loc: cfg.Location}
	queue := &prqueue.Service{Pool: pool, Sync: syncer}
	handler, err := httpserver.New(&api.Server{Pool: pool, Sprints: sprints, Backups: bk, UploadDir: cfg.UploadDir, Sync: syncer, Queue: queue, Loc: cfg.Location, AppURL: "http://" + cfg.Addr})
	if err != nil {
		return err
	}
	if cfg.Scheduler {
		go (&scheduler.Scheduler{
			Backups: bk, UploadDir: cfg.UploadDir, Sprints: sprints, Loc: cfg.Location, BackupAt: "03:00",
			Sync: syncer, SyncEvery: 2 * time.Hour, SyncFrom: "08:00", SyncTo: "19:00",
			Queue: queue, QueueEvery: 15 * time.Minute,
			AppURL: "http://" + cfg.Addr,
		}).Run(ctx)
	} else {
		slog.Info("scheduler dimatikan (CATATANKU_SCHEDULER=off)")
	}

	srv := &http.Server{Addr: cfg.Addr, Handler: handler, ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdown)
	}()
	slog.Info("Runut berjalan", "url", "http://"+cfg.Addr, "versi", config.Version)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func importXLSX(ctx context.Context, cfg config.Config, args []string) error {
	fs := flag.NewFlagSet("import-xlsx", flag.ExitOnError)
	dry := fs.Bool("dry-run", false, "baca & cocokkan saja, tanpa menyimpan")
	force := fs.Bool("force", false, "tetap impor walau database sudah berisi data")
	var file string
	for len(args) > 0 { // izinkan flag sebelum atau sesudah nama file
		if err := fs.Parse(args); err != nil {
			return err
		}
		if fs.NArg() == 0 {
			break
		}
		file, args = fs.Arg(0), fs.Args()[1:]
	}
	if file == "" {
		return errors.New("pemakaian: runut import-xlsx <file.xlsx> [--dry-run] [--force]")
	}
	pool, err := connect(ctx, cfg, 0)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := store.Migrate(ctx, pool); err != nil {
		return err
	}
	if !*dry {
		f, err := backups(cfg).Create(ctx, "sebelum-impor")
		if err != nil {
			return fmt.Errorf("backup sebelum impor gagal: %w", err)
		}
		fmt.Println("Backup sebelum impor:", f.Path)
	}
	res, err := importer.Run(ctx, pool, file, cfg.Location, *dry, *force)
	if err != nil {
		return err
	}
	mode := "Diimpor"
	if *dry {
		mode = "Dry-run (tidak disimpan)"
	}
	fmt.Printf("%s: %d kegiatan, %d PR, %d project baru, %d pemetaan repo, %d orang (%d baris 'PR Review' di Log dilewati)\n",
		mode, res.Activities, res.PullRequests, res.Projects, res.Repos, res.People, res.SkippedPRReviewRows)
	if len(res.Mismatches) == 0 {
		fmt.Println("Cocok-silang per hari: semua sama dengan Excel ✓")
	} else {
		fmt.Println("Cocok-silang per hari: ada selisih")
		for _, m := range res.Mismatches {
			fmt.Println("  -", m)
		}
	}
	return nil
}

// ---------- launchd ----------

const label = "com.catatanku"

func plistPath() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Library", "LaunchAgents", label+".plist")
}

func install(cfg config.Config) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	exe, _ = filepath.EvalSymlinks(exe)
	home, _ := os.UserHomeDir()
	logPath := filepath.Join(home, "Library", "Logs", "runut.log")
	plist := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key><array><string>%s</string><string>serve</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/opt/homebrew/opt/postgresql@18/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>DATABASE_URL</key><string>%s</string>
    <key>CATATANKU_BACKUP_DIR</key><string>%s</string>
  </dict>
  <key>StandardOutPath</key><string>%s</string>
  <key>StandardErrorPath</key><string>%s</string>
</dict>
</plist>
`, label, exe, cfg.DatabaseURL, cfg.BackupDir, logPath, logPath)
	if err := os.MkdirAll(filepath.Dir(plistPath()), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(plistPath(), []byte(plist), 0o644); err != nil {
		return err
	}
	domain := fmt.Sprintf("gui/%d", os.Getuid())
	_ = exec.Command("launchctl", "bootout", domain+"/"+label).Run() // abaikan bila belum terpasang
	// bootout berjalan asinkron; bootstrap gagal (error 5) bila layanan lama belum benar-benar berhenti.
	var out []byte
	for i := 0; i < 20; i++ {
		if out, err = exec.Command("launchctl", "bootstrap", domain, plistPath()).CombinedOutput(); err == nil {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if err != nil {
		return fmt.Errorf("launchctl bootstrap: %v: %s", err, out)
	}
	fmt.Printf("Terpasang: %s\nBinary: %s\nLog: %s\n", plistPath(), exe, logPath)
	return waitHealthy(cfg, 20*time.Second)
}

func uninstall() error {
	domain := fmt.Sprintf("gui/%d", os.Getuid())
	_ = exec.Command("launchctl", "bootout", domain+"/"+label).Run()
	if err := os.Remove(plistPath()); err != nil && !os.IsNotExist(err) {
		return err
	}
	fmt.Println("Layanan dilepas. Data di database & backup tidak disentuh.")
	return nil
}

func status(cfg config.Config) error {
	if _, err := os.Stat(plistPath()); err == nil {
		fmt.Println("Layanan launchd: terpasang (" + plistPath() + ")")
	} else {
		fmt.Println("Layanan launchd: belum terpasang")
	}
	return waitHealthy(cfg, 0)
}

func waitHealthy(cfg config.Config, wait time.Duration) error {
	url := "http://" + cfg.Addr + "/api/v1/healthz"
	deadline := time.Now().Add(wait)
	for {
		resp, err := http.Get(url)
		if err == nil {
			body, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			fmt.Printf("Server: %s → %s\n", url, body)
			return nil
		}
		if time.Now().After(deadline) {
			fmt.Printf("Server: tidak menjawab di %s (%v)\n", url, err)
			return nil
		}
		time.Sleep(500 * time.Millisecond)
	}
}
