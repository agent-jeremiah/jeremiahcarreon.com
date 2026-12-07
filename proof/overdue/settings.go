package main

import (
	_ "embed"
	"encoding/json"
	"errors"
)

// settingsJSON is the one settings file. It is built into the program, so a
// person never edits it and it cannot go missing.
//
//go:embed settings.json
var settingsJSON []byte

// Columns names the four columns the program reads from the CSV header.
type Columns struct {
	Invoice   string `json:"invoice"`
	Customer  string `json:"customer"`
	DueDate   string `json:"due_date"`
	AmountDue string `json:"amount_due"`
}

// Settings is what settings.json holds.
type Settings struct {
	Name     string  `json:"name"`
	Columns  Columns `json:"columns"`
	DaysLate int     `json:"days_late"`
	Currency string  `json:"currency_symbol"`
}

func loadSettings() (Settings, error) {
	var s Settings
	if err := json.Unmarshal(settingsJSON, &s); err != nil {
		return s, err
	}
	c := s.Columns
	if s.Name == "" || c.Invoice == "" || c.Customer == "" || c.DueDate == "" || c.AmountDue == "" {
		return s, errors.New("settings.json is missing a name or a column")
	}
	if s.DaysLate < 1 {
		return s, errors.New("settings.json days_late must be 1 or more")
	}
	return s, nil
}
