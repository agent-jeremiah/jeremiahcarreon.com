package main

import (
	"os"
	"testing"
	"time"
)

// The sample must show every case on any day it is run: overdue rows dated
// well in the past, rows not due until 2030, paid rows, and one bad row.
func TestSampleFile(t *testing.T) {
	f, err := os.Open("sample-invoices.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	p, err := PickOverdue(f, testSettings(t), time.Date(2029, 12, 31, 12, 0, 0, 0, time.Local))
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Overdue) != 5 || p.NotDue != 2 || p.Paid != 2 || len(p.Skipped) != 1 {
		t.Errorf("overdue %d, not due %d, paid %d, skipped %d, want 5, 2, 2, 1",
			len(p.Overdue), p.NotDue, p.Paid, len(p.Skipped))
	}
	if len(p.Skipped) == 1 && p.Skipped[0].Line != 9 {
		t.Errorf("skipped line %d, want 9", p.Skipped[0].Line)
	}
}
