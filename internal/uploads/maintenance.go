package uploads

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/adi-santoso/runut/internal/store"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const uploadRetention = 24 * time.Hour

type noteUploadReferences struct {
	ContentMD  string
	MDAppendix string
	Cover      []byte
}

var uploadMarkdownReference = regexp.MustCompile(`/api/v1/uploads/([0-9a-f]{64})/`)

// findReferencedUploadIDs mengumpulkan rujukan dari Markdown isi, appendix,
// dan sampul. Semua catatan diberikan, termasuk yang sudah masuk sampah.
func findReferencedUploadIDs(notes []noteUploadReferences) map[string]struct{} {
	ids := make(map[string]struct{})
	for _, note := range notes {
		for _, text := range []string{note.ContentMD, note.MDAppendix} {
			for _, match := range uploadMarkdownReference.FindAllStringSubmatch(text, -1) {
				ids[match[1]] = struct{}{}
			}
		}
		var cover struct {
			Type string `json:"type"`
			ID   string `json:"id"`
		}
		if json.Unmarshal(note.Cover, &cover) == nil && cover.Type == "upload" && isHashID(cover.ID) {
			ids[cover.ID] = struct{}{}
		}
	}
	return ids
}

func isHashID(id string) bool {
	if len(id) != sha256.Size*2 {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil && id == strings.ToLower(id)
}

// CleanupUnreferenced menghapus upload tanpa rujukan yang telah berumur 24 jam.
// Advisory lock menyerialkan POST upload; SHARE lock mencegah catatan baru atau
// perubahan isi menambahkan rujukan sesudah pemeriksaan terakhir.
func CleanupUnreferenced(ctx context.Context, pool *pgxpool.Pool, files Store, now time.Time) (int, error) {
	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", MaintenanceLockID); err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, "LOCK TABLE notes IN SHARE MODE"); err != nil {
		return 0, err
	}
	q := store.New(tx)
	candidates, err := q.ListUploadsOlderThan(ctx, now.Add(-uploadRetention))
	if err != nil {
		return 0, err
	}
	if len(candidates) == 0 {
		if err := tx.Commit(ctx); err != nil {
			return 0, err
		}
		return 0, nil
	}
	rows, err := q.ListNoteUploadReferences(ctx)
	if err != nil {
		return 0, err
	}
	refs := make([]noteUploadReferences, 0, len(rows))
	for _, row := range rows {
		refs = append(refs, noteUploadReferences{ContentMD: row.ContentMd, MDAppendix: row.MdAppendix, Cover: row.Cover})
	}
	referenced := findReferencedUploadIDs(refs)
	var ids []string
	for _, id := range candidates {
		if _, ok := referenced[id]; !ok {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		if err := tx.Commit(ctx); err != nil {
			return 0, err
		}
		return 0, nil
	}

	var staged []stagedUpload
	rollback := func(cause error) error {
		if restoreErr := restoreUploads(staged); restoreErr != nil {
			return errors.Join(cause, fmt.Errorf("memulihkan file upload setelah gagal: %w", restoreErr))
		}
		return cause
	}
	for _, id := range ids {
		entry, exists, err := stageUpload(files, id)
		if err != nil {
			return 0, rollback(err)
		}
		if exists {
			staged = append(staged, entry)
		}
	}
	n, err := q.DeleteUploads(ctx, ids)
	if err != nil {
		return 0, rollback(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, rollback(err)
	}
	if err := discardStagedUploads(staged); err != nil {
		return int(n), fmt.Errorf("metadata upload terhapus, tetapi file karantina gagal dibersihkan: %w", err)
	}
	return int(n), nil
}

type stagedUpload struct {
	original      string
	quarantined   string
	quarantineDir string
}

func stageUpload(files Store, id string) (stagedUpload, bool, error) {
	path, err := files.Path(id)
	if err != nil {
		return stagedUpload{}, false, err
	}
	parentInfo, err := os.Lstat(filepath.Dir(path))
	if os.IsNotExist(err) {
		return stagedUpload{}, false, nil
	}
	if err != nil {
		return stagedUpload{}, false, err
	}
	if !parentInfo.IsDir() || parentInfo.Mode()&os.ModeSymlink != 0 {
		return stagedUpload{}, false, fmt.Errorf("folder upload %s bukan direktori biasa", id)
	}
	pathInfo, err := os.Lstat(path)
	if os.IsNotExist(err) {
		return stagedUpload{}, false, nil
	}
	if err != nil {
		return stagedUpload{}, false, err
	}
	if !pathInfo.Mode().IsRegular() || pathInfo.Mode()&os.ModeSymlink != 0 {
		return stagedUpload{}, false, fmt.Errorf("file upload %s bukan file biasa", id)
	}
	f, err := files.Open(id)
	if err != nil {
		return stagedUpload{}, false, err
	}
	h := sha256.New()
	_, copyErr := io.Copy(h, f)
	openInfo, statErr := f.Stat()
	closeErr := f.Close()
	if copyErr != nil {
		return stagedUpload{}, false, copyErr
	}
	if statErr != nil {
		return stagedUpload{}, false, statErr
	}
	if closeErr != nil {
		return stagedUpload{}, false, closeErr
	}
	if hex.EncodeToString(h.Sum(nil)) != id {
		return stagedUpload{}, false, fmt.Errorf("hash file upload %s tidak cocok", id)
	}
	latestInfo, err := os.Lstat(path)
	if err != nil {
		return stagedUpload{}, false, err
	}
	if !latestInfo.Mode().IsRegular() || !os.SameFile(openInfo, latestInfo) {
		return stagedUpload{}, false, fmt.Errorf("file upload %s berubah saat diperiksa", id)
	}
	quarantineDir, err := os.MkdirTemp(filepath.Dir(path), ".gc-")
	if err != nil {
		return stagedUpload{}, false, err
	}
	quarantined := filepath.Join(quarantineDir, id)
	if err := os.Rename(path, quarantined); err != nil {
		os.Remove(quarantineDir)
		if os.IsNotExist(err) {
			return stagedUpload{}, false, nil
		}
		return stagedUpload{}, false, err
	}
	return stagedUpload{original: path, quarantined: quarantined, quarantineDir: quarantineDir}, true, nil
}

func restoreUploads(staged []stagedUpload) error {
	var errs []error
	for i := len(staged) - 1; i >= 0; i-- {
		item := staged[i]
		restored := false
		if _, err := os.Lstat(item.original); err == nil {
			errs = append(errs, fmt.Errorf("tidak memulihkan %s karena jalur asal sudah ada", item.original))
		} else if !os.IsNotExist(err) {
			errs = append(errs, err)
		} else if err := os.Rename(item.quarantined, item.original); err != nil {
			errs = append(errs, err)
		} else {
			restored = true
		}
		// Keep the quarantine if restoration failed; deleting it would turn a
		// recoverable rollback failure into permanent data loss.
		if restored {
			if err := os.Remove(item.quarantineDir); err != nil && !os.IsNotExist(err) {
				errs = append(errs, err)
			}
		}
	}
	return errors.Join(errs...)
}

func discardStagedUploads(staged []stagedUpload) error {
	var errs []error
	for _, item := range staged {
		if err := os.Remove(item.quarantined); err != nil && !os.IsNotExist(err) {
			errs = append(errs, err)
			continue
		}
		if err := os.Remove(item.quarantineDir); err != nil && !os.IsNotExist(err) {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}
