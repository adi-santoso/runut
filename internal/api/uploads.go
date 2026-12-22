package api

import (
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/adi-santoso/runut/internal/store"
	"github.com/adi-santoso/runut/internal/uploads"
)

func uploadAPIFile(row store.Upload) Upload {
	link := "/api/v1/uploads/" + row.ID + "/" + url.PathEscape(row.Filename)
	var width, height *int
	if row.Width != nil {
		v := int(*row.Width)
		width = &v
	}
	if row.Height != nil {
		v := int(*row.Height)
		height = &v
	}
	return Upload{Id: row.ID, Url: link, Filename: row.Filename, Mime: row.Mime, SizeBytes: row.SizeBytes, Width: width, Height: height}
}

func uploadFileResponse(err error) error {
	switch {
	case errors.Is(err, uploads.ErrTooLarge):
		return &httpError{status: http.StatusRequestEntityTooLarge, title: "Berkas terlalu besar", detail: "ukuran maksimum 25 MB"}
	case errors.Is(err, uploads.ErrUnsupported):
		return badRequest("jenis berkas tidak didukung atau isinya tidak valid")
	default:
		return err
	}
}

// UploadFile menyimpan hash file dan metadata dalam transaksi yang diserialkan terhadap pembersih upload.
func (s *Server) UploadFile(ctx context.Context, r UploadFileRequestObject) (UploadFileResponseObject, error) {
	if r.Body == nil {
		return nil, badRequest("field multipart file wajib diisi")
	}
	part, err := r.Body.NextPart()
	if err != nil {
		return nil, badRequest("field multipart file wajib diisi")
	}
	if part.FormName() != "file" || part.FileName() == "" {
		return nil, badRequest("field multipart file wajib berisi berkas")
	}
	fileStore := uploads.Store{Dir: s.UploadDir}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, uploads.MaintenanceLockID); err != nil {
		return nil, err
	}
	file, err := fileStore.Save(part, part.FileName())
	if err != nil {
		return nil, uploadFileResponse(err)
	}
	if _, err := r.Body.NextPart(); err != io.EOF {
		if file.Created {
			if removeErr := fileStore.Remove(file.ID); removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
				err = errors.Join(err, fmt.Errorf("menghapus file upload yang belum tersimpan: %w", removeErr))
			}
		}
		if err == nil {
			return nil, badRequest("unggah satu berkas dalam field file")
		}
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			return nil, uploadFileResponse(uploads.ErrTooLarge)
		}
		return nil, badRequest("format multipart tidak valid")
	}
	var width, height *int32
	if file.Width != nil {
		v := int32(*file.Width)
		width = &v
	}
	if file.Height != nil {
		v := int32(*file.Height)
		height = &v
	}
	row, err := store.New(tx).UpsertUpload(ctx, store.UpsertUploadParams{
		ID: file.ID, Filename: file.Filename, Mime: file.MIME, SizeBytes: file.SizeBytes, Width: width, Height: height,
	})
	if err != nil {
		if file.Created {
			if removeErr := fileStore.Remove(file.ID); removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
				return nil, errors.Join(err, fmt.Errorf("menghapus file upload yang belum tersimpan: %w", removeErr))
			}
		}
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return UploadFile201JSONResponse(uploadAPIFile(row)), nil
}

// GetUpload melayani berkas dengan MIME dari metadata, tanpa mempercayai nama pada URL.
func (s *Server) GetUpload(ctx context.Context, r GetUploadRequestObject) (GetUploadResponseObject, error) {
	fileStore := uploads.Store{Dir: s.UploadDir}
	if _, err := fileStore.Path(r.Id); err != nil {
		return nil, badRequest("id upload tidak valid")
	}
	row, err := s.q().GetUpload(ctx, r.Id)
	if err != nil {
		return nil, err
	}
	f, err := fileStore.Open(r.Id)
	if err != nil {
		return nil, NotFound("berkas tidak ditemukan")
	}
	stat, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, err
	}
	cache := "public, max-age=31536000, immutable"
	noSniff := "nosniff"
	var disposition *string
	if !strings.HasPrefix(row.Mime, "image/") {
		v := mime.FormatMediaType("attachment", map[string]string{"filename": row.Filename})
		disposition = &v
	}
	headers := GetUpload200ResponseHeaders{CacheControl: &cache, XContentTypeOptions: &noSniff, ContentDisposition: disposition}
	return uploadDownloadResponse(row.Mime, f, stat.Size(), headers)
}

func uploadDownloadResponse(mimeType string, body io.Reader, size int64, headers GetUpload200ResponseHeaders) (GetUploadResponseObject, error) {
	switch mimeType {
	case "image/png":
		return GetUpload200ImagepngResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "image/jpeg":
		return GetUpload200ImagejpegResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "image/gif":
		return GetUpload200ImagegifResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "image/webp":
		return GetUpload200ImagewebpResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "application/pdf":
		return GetUpload200ApplicationpdfResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "application/zip":
		return GetUpload200ApplicationzipResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
		return GetUpload200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
		return GetUpload200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
		return GetUpload200ApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse{Body: body, Headers: headers, ContentLength: size}, nil
	case "text/plain; charset=utf-8":
		return GetUpload200TextplainCharsetUtf8Response{Body: body, Headers: headers, ContentLength: size}, nil
	case "text/markdown; charset=utf-8":
		return GetUpload200TextmarkdownCharsetUtf8Response{Body: body, Headers: headers, ContentLength: size}, nil
	case "text/csv; charset=utf-8":
		return GetUpload200TextcsvCharsetUtf8Response{Body: body, Headers: headers, ContentLength: size}, nil
	default:
		return nil, fmt.Errorf("MIME upload tidak terdaftar di OpenAPI: %s", mimeType)
	}
}
