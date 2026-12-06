// Package data holds the sample's invented data. The files are built into
// the binary, so a run and a test read the same bytes.
package data

import "embed"

// Files holds ehr.json, recorded-pick.json, and letter.txt.
//
//go:embed ehr.json recorded-pick.json letter.txt
var Files embed.FS
