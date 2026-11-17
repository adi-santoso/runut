// Package web menyimpan hasil build frontend (web/dist) di dalam binary.
package web

import "embed"

//go:embed all:dist
var Dist embed.FS
