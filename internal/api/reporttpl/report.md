# {{.Title}}

{{.Range}} · {{.Meta}}

## Ringkasan

{{.Narrative}}

## Angka utama

| | Jumlah | Keterangan |
|---|---:|---|
{{- range .Numbers}}
| {{.Label}} | {{.Value}} | {{.Note}} |
{{- end}}

{{if .Projects -}}
## Per project

| Project | PR direview | Kegiatan | Keputusan |
|---|---:|---:|---:|
{{- range .Projects}}
| {{cell .Name}} | {{.PullRequests}} | {{.Activities}} | {{.Decisions}} |
{{- end}}
{{- end}}

{{if .Decisions -}}
## Keputusan teknis
{{range .Decisions}}
### {{.Title}}

{{day .Date.Time}}{{with .ProjectName}} · {{.}}{{end}} · {{dstatus .Status}}{{with .People}} · {{people .}}{{end}}
{{with .Context}}
- **Konteks:** {{oneline .}}{{end}}{{with .Options}}
- **Opsi:** {{oneline .}}{{end}}{{with .Decision}}
- **Keputusan:** {{oneline .}}{{end}}{{with .Rationale}}
- **Alasan:** {{oneline .}}{{end}}{{with .Consequences}}
- **Dampak:** {{oneline .}}{{end}}
{{range .Links}}- {{if .Label}}[{{str .Label}}]({{.Url}}){{else}}<{{.Url}}>{{end}}
{{end}}
{{- end}}
{{- end}}

{{if .Personal -}}
{{if .Days -}}
## Kegiatan per hari
{{range .Days}}
**{{.Label}}**
{{range .Activities}}
- {{.Title}} — {{.CategoryName}}{{with .ProjectName}} · {{.}}{{end}}{{with .DurationMin}} · {{mins .}}{{end}}{{with span .}} · {{.}}{{end}}{{if ne .Status "done"}} · _{{status .Status}}_{{end}}{{with .People}} · {{people .}}{{end}}{{range .Links}} · [{{if .Label}}{{str .Label}}{{else}}link{{end}}]({{.Url}}){{end}}
{{- end}}
{{end}}
{{- end}}

{{if .PRs -}}
## Daftar PR direview ({{len .PRs}})

| Tanggal | Project | PR | Author | Hasil | Ronde | Komentar |
|---|---|---|---|---|---:|---:|
{{- range .PRs}}
| {{day .ReviewDate.Time}} | {{cell (str .ProjectName)}} | [{{repo .Repo}} #{{.Number}}]({{.Url}}) {{cell .Title}} | {{str .AuthorLogin}} | {{result .Result}} | {{.ReviewRound}} | {{.MyCommentCount}} |
{{- end}}
{{- end}}

{{if .Authors -}}
## Per author

| Author | PR | Perlu revisi |
|---|---:|---:|
{{- range .Authors}}
| {{with .Name}}{{.}} ({{end}}{{.Login}}{{if .Name}}){{end}} | {{.PullRequests}} | {{.NeededRevision}} |
{{- end}}
{{- end}}
{{- else -}}
{{if .Highlights -}}
## Sorotan
{{range .Highlights}}
- **{{.Title}}** — {{.CategoryName}}{{with .ProjectName}} · {{.}}{{end}} · {{day .Date.Time}}
{{- end}}
{{- end}}

{{if .S.ByCategory -}}
## Kegiatan lain

{{range .S.ByCategory}}- {{.Name}}: {{.Activities}}
{{end}}
{{- end}}
{{- end}}

---
_Dibuat oleh catatanku {{.Version}} · {{.Generated}}_
