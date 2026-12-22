// Package web menyimpan hasil build frontend (web/dist) di dalam binary.
package web

import "embed"

//go:embed all:dist
var Dist embed.FS

// Ikon untuk laporan HTML mandiri, termasuk saat web/dist belum dibangun.
//
//go:embed public/runut-icon.png
var Icon []byte
