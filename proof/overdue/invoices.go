package main

import (
	"bufio"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// ErrEmptyFile means the file has no header line at all.
var ErrEmptyFile = errors.New("The file is empty. Pick the invoice export again.")

// Invoice is one row that the program could read.
type Invoice struct {
	Number      string
	Customer    string
	Due         time.Time // midnight UTC on the due date
	AmountCents int64
	DaysLate    int
}

// Skipped is a row the program could not use, with its line in the file.
type Skipped struct {
	Line   int
	Reason string
}

// Pick is the result of reading one file.
type Pick struct {
	Overdue []Invoice // most days late first
	Skipped []Skipped
	NotDue  int // rows that are fine but not late enough
	Paid    int // rows with nothing left to pay
	Rows    int // data rows, not counting the header
}

// TotalCents adds up what the overdue invoices owe.
func (p Pick) TotalCents() int64 {
	var sum int64
	for _, inv := range p.Overdue {
		sum += inv.AmountCents
	}
	return sum
}

// PickOverdue reads an invoice export and picks the invoices past due.
// today comes from the caller so tests can fix it. Only its date counts.
func PickOverdue(r io.Reader, s Settings, today time.Time) (Pick, error) {
	var p Pick
	br := bufio.NewReader(r)
	if b, err := br.Peek(3); err == nil && string(b) == "\xEF\xBB\xBF" {
		br.Discard(3) // Excel starts a CSV with a byte order mark
	}
	cr := csv.NewReader(br)
	cr.FieldsPerRecord = -1 // a short row is skipped with a reason, not fatal

	head, err := cr.Read()
	if err == io.EOF {
		return p, ErrEmptyFile
	}
	if err != nil {
		return p, errors.New("The first line of the file could not be read. Check that the file is a CSV export.")
	}

	col := map[string]int{}
	for i, name := range head {
		key := normalize(name)
		if _, dup := col[key]; !dup {
			col[key] = i
		}
	}
	want := []string{s.Columns.Invoice, s.Columns.Customer, s.Columns.DueDate, s.Columns.AmountDue}
	idx := make([]int, len(want))
	var missing []string
	last := 0
	for i, name := range want {
		j, ok := col[normalize(name)]
		if !ok {
			missing = append(missing, `"`+name+`"`)
			continue
		}
		idx[i] = j
		last = max(last, j)
	}
	if len(missing) > 0 {
		return p, fmt.Errorf("The file has no column named %s. The first line must name these columns: %s.",
			strings.Join(missing, " or "), strings.Join(want, ", "))
	}

	day := dateOnly(today)
	seen := map[string]bool{}
	for {
		rec, err := cr.Read()
		if err == io.EOF {
			break
		}
		var pe *csv.ParseError
		if errors.As(err, &pe) {
			p.Rows++
			p.Skipped = append(p.Skipped, Skipped{pe.StartLine, "This row could not be read. Check its quote marks."})
			continue
		}
		if err != nil {
			return p, errors.New("The file could not be read to the end.")
		}
		p.Rows++
		line, _ := cr.FieldPos(0)
		skip := func(reason string) { p.Skipped = append(p.Skipped, Skipped{line, reason}) }

		if len(rec) <= last {
			skip("This row is missing columns.")
			continue
		}
		num := strings.TrimSpace(rec[idx[0]])
		customer := strings.TrimSpace(rec[idx[1]])
		dueText := strings.TrimSpace(rec[idx[2]])
		amountText := strings.TrimSpace(rec[idx[3]])

		if num == "" {
			skip("This row has no invoice number.")
			continue
		}
		due, ok := parseDate(dueText)
		if !ok {
			if dueText == "" {
				skip("This row has no due date.")
			} else {
				skip(fmt.Sprintf("The due date %q is not a date this program reads. Use 2026-11-30 or 11/30/2026.", clip(dueText, 30)))
			}
			continue
		}
		cents, ok := parseAmount(amountText, s.Currency)
		if !ok {
			if amountText == "" {
				skip("This row has no amount due.")
			} else {
				skip(fmt.Sprintf("The amount due %q is not a number this program reads. Use 1234.50 or $1,234.50.", clip(amountText, 30)))
			}
			continue
		}
		if seen[num] {
			skip(fmt.Sprintf("Invoice %s is in the file more than once. Only the first row is used.", clip(num, 30)))
			continue
		}
		seen[num] = true

		if cents <= 0 {
			p.Paid++
			continue
		}
		late := int(day.Sub(due).Hours() / 24)
		if late < s.DaysLate {
			p.NotDue++
			continue
		}
		p.Overdue = append(p.Overdue, Invoice{Number: num, Customer: customer, Due: due, AmountCents: cents, DaysLate: late})
	}
	sort.SliceStable(p.Overdue, func(i, j int) bool {
		a, b := p.Overdue[i], p.Overdue[j]
		if a.DaysLate != b.DaysLate {
			return a.DaysLate > b.DaysLate
		}
		return a.Number < b.Number
	})
	return p, nil
}

// normalize makes header names match without regard to case or extra spaces.
func normalize(s string) string {
	return strings.ToLower(strings.Join(strings.Fields(s), " "))
}

func dateOnly(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// parseDate reads 2026-11-30 or 11/30/2026 (and 1/5/2026).
func parseDate(s string) (time.Time, bool) {
	for _, layout := range []string{"2006-01-02", "1/2/2006"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}

var amountPattern = regexp.MustCompile(`^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$`)

// parseAmount reads 1234.50, $1,234.50, $12, -5.00 into cents.
func parseAmount(s, symbol string) (int64, bool) {
	neg := false
	if rest, ok := strings.CutPrefix(s, "-"); ok {
		neg, s = true, rest
	}
	if symbol != "" {
		s = strings.TrimPrefix(s, symbol)
	}
	if rest, ok := strings.CutPrefix(s, "-"); ok && !neg {
		neg, s = true, rest
	}
	if !amountPattern.MatchString(s) {
		return 0, false
	}
	whole, frac, _ := strings.Cut(s, ".")
	whole = strings.ReplaceAll(whole, ",", "")
	if len(whole) > 15 {
		return 0, false
	}
	w, err := strconv.ParseInt(whole, 10, 64)
	if err != nil {
		return 0, false
	}
	var f int64
	switch len(frac) {
	case 1:
		f = int64(frac[0]-'0') * 10
	case 2:
		f = int64(frac[0]-'0')*10 + int64(frac[1]-'0')
	}
	cents := w*100 + f
	if neg {
		cents = -cents
	}
	return cents, true
}

// clip shortens text to n characters, ending in an ellipsis if it was cut.
func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)
	return strings.TrimSpace(string(r[:n-1])) + "…"
}
