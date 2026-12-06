// Package data holds the invented sample data, built into the program so
// it runs from any folder.
package data

import _ "embed"

// EHR is the fake EHR's records.
//
//go:embed ehr.json
var EHR []byte

// RecordedPick is the recorded model reply. No model is called.
//
//go:embed recorded-pick.json
var RecordedPick []byte

// Letter is the letter template.
//
//go:embed letter.txt
var Letter string
