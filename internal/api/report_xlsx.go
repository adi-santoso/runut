package api

import (
	"strconv"
	"strings"

	"github.com/xuri/excelize/v2"
)

// renderXLSX: sheet Ringkasan, Per project, Kegiatan, Keputusan, dan (versi pribadi) PR & Author.
func renderXLSX(doc reportDoc) ([]byte, error) {
	doc = reportDocWithAbsoluteInternalLinks(doc)
	f := excelize.NewFile()
	defer f.Close()

	title, _ := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true, Size: 16, Color: "121422"}})
	bold, _ := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}})
	wrap, _ := f.NewStyle(&excelize.Style{Alignment: &excelize.Alignment{WrapText: true, Vertical: "top"}})
	head, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "FFFFFF"},
		Fill: excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{"2F5BFF"}},
	})
	link, _ := f.NewStyle(&excelize.Style{Font: &excelize.Font{Color: "2F5BFF", Underline: "single"}})

	// table menulis header + baris mulai dari baris `start`, lalu mengaktifkan filter.
	table := func(sheet string, start int, headers []string, widths []float64, rows [][]any) {
		for c, h := range headers {
			cell, _ := excelize.CoordinatesToCellName(c+1, start)
			f.SetCellValue(sheet, cell, h)
			col, _ := excelize.ColumnNumberToName(c + 1)
			if c < len(widths) {
				f.SetColWidth(sheet, col, col, widths[c])
			}
		}
		last, _ := excelize.CoordinatesToCellName(len(headers), start)
		f.SetCellStyle(sheet, "A"+itoa(start), last, head)
		for r, row := range rows {
			for c, v := range row {
				cell, _ := excelize.CoordinatesToCellName(c+1, start+1+r)
				f.SetCellValue(sheet, cell, v)
			}
		}
		if len(rows) > 0 {
			end, _ := excelize.CoordinatesToCellName(len(headers), start+len(rows))
			f.AutoFilter(sheet, "A"+itoa(start)+":"+end, nil)
		}
		f.SetPanes(sheet, &excelize.Panes{Freeze: true, YSplit: start, TopLeftCell: "A" + itoa(start+1), ActivePane: "bottomLeft"})
	}

	// --- Ringkasan ---
	sh := "Ringkasan"
	f.SetSheetName("Sheet1", sh)
	f.SetColWidth(sh, "A", "A", 24)
	f.SetColWidth(sh, "B", "B", 18)
	f.SetColWidth(sh, "C", "C", 60)
	f.SetCellValue(sh, "A1", doc.Title)
	f.SetCellStyle(sh, "A1", "A1", title)
	f.SetCellValue(sh, "A2", doc.Range+" · "+doc.Meta)
	f.MergeCell(sh, "A4", "C4")
	f.SetCellValue(sh, "A4", strings.ReplaceAll(doc.Narrative, "**", ""))
	f.SetCellStyle(sh, "A4", "C4", wrap)
	f.SetRowHeight(sh, 4, float64(18*(len(doc.Narrative)/110+2)))
	row := 6
	f.SetCellValue(sh, "A"+itoa(row), "Angka utama")
	f.SetCellStyle(sh, "A"+itoa(row), "A"+itoa(row), bold)
	for _, n := range doc.Numbers {
		row++
		f.SetCellValue(sh, "A"+itoa(row), n.Label)
		f.SetCellValue(sh, "B"+itoa(row), n.Value)
		f.SetCellValue(sh, "C"+itoa(row), n.Note)
	}
	row += 2
	f.SetCellValue(sh, "A"+itoa(row), "Kegiatan per kategori")
	f.SetCellStyle(sh, "A"+itoa(row), "A"+itoa(row), bold)
	for _, c := range doc.S.ByCategory {
		row++
		f.SetCellValue(sh, "A"+itoa(row), c.Name)
		f.SetCellValue(sh, "B"+itoa(row), c.Activities)
		if c.Minutes > 0 {
			f.SetCellValue(sh, "C"+itoa(row), minutesLabel(c.Minutes))
		}
	}
	row += 2
	f.SetCellValue(sh, "A"+itoa(row), "Dibuat oleh catatanku "+doc.Version+" · "+doc.Generated)

	// --- Per hari & per project ---
	sh = "Per project"
	f.NewSheet(sh)
	var rows [][]any
	for _, p := range doc.Projects {
		rows = append(rows, []any{p.Name, p.PullRequests, p.Activities, p.Decisions})
	}
	table(sh, 1, []string{"Project", "PR direview", "Kegiatan", "Keputusan"}, []float64{28, 14, 12, 12}, rows)

	sh = "Per hari"
	f.NewSheet(sh)
	rows = nil
	for _, d := range doc.S.Daily {
		rows = append(rows, []any{d.Date.Time, hariPendek[d.Date.Time.Weekday()], d.PullRequests, d.Activities, d.Decisions})
	}
	table(sh, 1, []string{"Tanggal", "Hari", "PR direview", "Kegiatan", "Keputusan"}, []float64{14, 8, 13, 12, 12}, rows)
	dateStyle, _ := f.NewStyle(&excelize.Style{NumFmt: 15}) // d-mmm-yy
	if len(rows) > 0 {
		f.SetCellStyle(sh, "A2", "A"+itoa(len(rows)+1), dateStyle)
	}

	// --- Kegiatan ---
	sh = "Kegiatan"
	f.NewSheet(sh)
	rows = nil
	for _, d := range doc.Days {
		for _, a := range d.Activities {
			var links []string
			for _, l := range a.Links {
				links = append(links, l.Url)
			}
			rows = append(rows, []any{a.Date.Time, deref(a.StartTime), deref(a.EndTime), deref(a.DurationMin), deref(a.ProjectName),
				a.CategoryName, a.Title, statusText[a.Status], joinNames(a.People), deref(a.Notes), strings.Join(links, " ")})
		}
	}
	if !doc.Personal {
		// Versi manajemen: tanpa catatan pribadi.
		for i := range rows {
			rows[i][9] = ""
		}
	}
	table(sh, 1, []string{"Tanggal", "Mulai", "Selesai", "Menit", "Project", "Kategori", "Kegiatan", "Status", "Orang", "Catatan", "Link"},
		[]float64{12, 8, 8, 8, 18, 16, 50, 12, 20, 40, 40}, rows)
	if len(rows) > 0 {
		f.SetCellStyle(sh, "A2", "A"+itoa(len(rows)+1), dateStyle)
	}

	// --- Keputusan ---
	sh = "Keputusan"
	f.NewSheet(sh)
	rows = nil
	for _, d := range doc.Decisions {
		rows = append(rows, []any{d.Date.Time, deref(d.ProjectName), d.Title, decisionText[d.Status], deref(d.Context), deref(d.Options),
			deref(d.Decision), deref(d.Rationale), deref(d.Consequences), joinNames(d.People)})
	}
	table(sh, 1, []string{"Tanggal", "Project", "Judul", "Status", "Konteks", "Opsi", "Keputusan", "Alasan", "Dampak", "Orang"},
		[]float64{12, 16, 40, 12, 40, 40, 40, 40, 30, 20}, rows)
	if len(rows) > 0 {
		f.SetCellStyle(sh, "A2", "A"+itoa(len(rows)+1), dateStyle)
		f.SetCellStyle(sh, "C2", "J"+itoa(len(rows)+1), wrap)
	}

	// --- PR (pribadi) ---
	if doc.Personal {
		sh = "PR"
		f.NewSheet(sh)
		rows = nil
		for _, p := range doc.PRs {
			rows = append(rows, []any{p.ReviewDate.Time, deref(p.ProjectName), p.Repo, p.Number, p.Title, deref(p.AuthorLogin),
				resultText[p.Result], p.ReviewRound, p.MyCommentCount, deref(p.ChangedFiles), deref(p.CommitsCount),
				deref(p.Additions), deref(p.Deletions), p.Url})
		}
		table(sh, 1, []string{"Tanggal", "Project", "Repo", "Nomor", "Judul", "Author", "Hasil", "Ronde", "Komentar", "File", "Commit", "+ baris", "− baris", "Link"},
			[]float64{12, 16, 28, 8, 55, 16, 16, 8, 10, 8, 8, 10, 10, 45}, rows)
		if len(rows) > 0 {
			f.SetCellStyle(sh, "A2", "A"+itoa(len(rows)+1), dateStyle)
			for i, p := range doc.PRs {
				cell := "N" + itoa(i+2)
				f.SetCellHyperLink(sh, cell, p.Url, "External")
				f.SetCellStyle(sh, cell, cell, link)
			}
		}

		sh = "Author"
		f.NewSheet(sh)
		rows = nil
		for _, a := range doc.Authors {
			rows = append(rows, []any{a.Login, deref(a.Name), a.PullRequests, a.NeededRevision})
		}
		table(sh, 1, []string{"Login GitHub", "Nama", "PR", "Perlu revisi"}, []float64{22, 22, 8, 14}, rows)
	}

	f.SetActiveSheet(0)
	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func itoa(n int) string { return strconv.Itoa(n) }
