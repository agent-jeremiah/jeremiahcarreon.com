package main

import (
	"errors"
	"strings"
	"testing"
	"time"
)

const header = "Invoice,Customer,Due date,Amount due\n"

// today is the injected "now" for these tests. The time of day is late on
// purpose: only the date may count.
var today = time.Date(2026, time.December, 6, 23, 30, 0, 0, time.Local)

func testSettings(t *testing.T) Settings {
	t.Helper()
	s, err := loadSettings()
	if err != nil {
		t.Fatalf("loadSettings: %v", err)
	}
	return s
}

func pickWith(t *testing.T, s Settings, csv string) Pick {
	t.Helper()
	p, err := PickOverdue(strings.NewReader(csv), s, today)
	if err != nil {
		t.Fatalf("PickOverdue: %v", err)
	}
	return p
}

func pick(t *testing.T, csv string) Pick {
	t.Helper()
	return pickWith(t, testSettings(t), csv)
}

func numbers(invs []Invoice) []string {
	out := make([]string, 0, len(invs))
	for _, inv := range invs {
		out = append(out, inv.Number)
	}
	return out
}

func sameStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestDefaultSettings(t *testing.T) {
	s := testSettings(t)
	if s.Name == "" {
		t.Error("settings name is empty")
	}
	if s.DaysLate != 1 {
		t.Errorf("days late = %d, want 1", s.DaysLate)
	}
	want := Columns{Invoice: "Invoice", Customer: "Customer", DueDate: "Due date", AmountDue: "Amount due"}
	if s.Columns != want {
		t.Errorf("columns = %+v, want %+v", s.Columns, want)
	}
}

func TestEdgeDaysWithDefaultLimit(t *testing.T) {
	// The default limit is 1 day late.
	p := pick(t, header+
		"A-0,Example Supply Co,2026-12-06,10.00\n"+ // due today: 0 days late
		"A-1,Example Supply Co,2026-12-05,10.00\n"+ // exactly the limit
		"A-2,Example Supply Co,2026-12-04,10.00\n"+ // one day past the limit
		"A-F,Example Supply Co,2026-12-07,10.00\n") // due tomorrow
	if got, want := numbers(p.Overdue), []string{"A-2", "A-1"}; !sameStrings(got, want) {
		t.Fatalf("overdue = %v, want %v", got, want)
	}
	if p.NotDue != 2 {
		t.Errorf("not due = %d, want 2", p.NotDue)
	}
	if p.Overdue[0].DaysLate != 2 || p.Overdue[1].DaysLate != 1 {
		t.Errorf("days late = %d, %d, want 2, 1", p.Overdue[0].DaysLate, p.Overdue[1].DaysLate)
	}
}

func TestEdgeDaysWithLimitOfThree(t *testing.T) {
	s := testSettings(t)
	s.DaysLate = 3
	p := pickWith(t, s, header+
		"B-2,Example Supply Co,2026-12-04,10.00\n"+ // one day before the limit
		"B-3,Example Supply Co,2026-12-03,10.00\n"+ // exactly the limit
		"B-4,Example Supply Co,2026-12-02,10.00\n") // one day after the limit
	if got, want := numbers(p.Overdue), []string{"B-4", "B-3"}; !sameStrings(got, want) {
		t.Fatalf("overdue = %v, want %v", got, want)
	}
	if p.NotDue != 1 {
		t.Errorf("not due = %d, want 1", p.NotDue)
	}
}

func TestBothDateForms(t *testing.T) {
	p := pick(t, header+
		"D-1,Example Supply Co,2026-11-30,10.00\n"+
		"D-2,Example Supply Co,11/30/2026,10.00\n"+
		"D-3,Example Supply Co,1/5/2026,10.00\n")
	if len(p.Skipped) != 0 {
		t.Fatalf("skipped = %+v, want none", p.Skipped)
	}
	nov30 := time.Date(2026, time.November, 30, 0, 0, 0, 0, time.UTC)
	jan5 := time.Date(2026, time.January, 5, 0, 0, 0, 0, time.UTC)
	got := map[string]Invoice{}
	for _, inv := range p.Overdue {
		got[inv.Number] = inv
	}
	for num, want := range map[string]time.Time{"D-1": nov30, "D-2": nov30, "D-3": jan5} {
		inv, ok := got[num]
		if !ok {
			t.Errorf("%s not picked as overdue", num)
			continue
		}
		if !inv.Due.Equal(want) {
			t.Errorf("%s due = %v, want %v", num, inv.Due, want)
		}
	}
	if got["D-1"].DaysLate != 6 {
		t.Errorf("D-1 days late = %d, want 6", got["D-1"].DaysLate)
	}
}

// A date like 03/04/2026 could be March 4 or April 3. The program reads it
// month first and lists it, so the page can say how it was read.
func TestTwoWayDatesAreListed(t *testing.T) {
	p := pick(t, header+
		"T-1,Example Supply Co,03/04/2026,10.00\n"+ // two ways
		"T-2,Example Supply Co,3/3/2026,10.00\n"+ // same either way
		"T-3,Example Supply Co,11/30/2026,10.00\n"+ // 30 is no month
		"T-4,Example Supply Co,2026-03-04,10.00\n"+ // year first is one way
		"T-5,Example Supply Co,12/1/2026,10.00\n"+ // two ways: December 1 or January 12
		"T-6,Example Supply Co,13/04/2026,10.00\n") // not a date this program reads
	want := []TwoWayDate{
		{Line: 2, Text: "03/04/2026", Read: time.Date(2026, time.March, 4, 0, 0, 0, 0, time.UTC)},
		{Line: 6, Text: "12/1/2026", Read: time.Date(2026, time.December, 1, 0, 0, 0, 0, time.UTC)},
	}
	if len(p.TwoWay) != len(want) {
		t.Fatalf("two-way dates = %+v, want %+v", p.TwoWay, want)
	}
	for i := range want {
		if p.TwoWay[i].Line != want[i].Line || p.TwoWay[i].Text != want[i].Text || !p.TwoWay[i].Read.Equal(want[i].Read) {
			t.Errorf("two-way date %d = %+v, want %+v", i, p.TwoWay[i], want[i])
		}
	}
	if len(p.Skipped) != 1 || p.Skipped[0].Line != 7 {
		t.Errorf("skipped = %+v, want only line 7", p.Skipped)
	}
}

func TestAmountForms(t *testing.T) {
	p := pick(t, header+
		"M-1,Example Supply Co,2026-01-01,1234.50\n"+
		"M-2,Example Supply Co,2026-01-01,\"$1,234.50\"\n"+
		"M-3,Example Supply Co,2026-01-01,$12\n"+
		"M-4,Example Supply Co,2026-01-01, 7.5 \n")
	if len(p.Skipped) != 0 {
		t.Fatalf("skipped = %+v, want none", p.Skipped)
	}
	want := map[string]int64{"M-1": 123450, "M-2": 123450, "M-3": 1200, "M-4": 750}
	for _, inv := range p.Overdue {
		if inv.AmountCents != want[inv.Number] {
			t.Errorf("%s amount = %d cents, want %d", inv.Number, inv.AmountCents, want[inv.Number])
		}
		delete(want, inv.Number)
	}
	if len(want) != 0 {
		t.Errorf("not picked: %v", want)
	}
}

func TestBadRowsAreSkippedWithLineAndReason(t *testing.T) {
	p := pick(t, header+
		"G-1,Example Supply Co,2026-01-01,10.00\n"+ // line 2, good
		"G-2,Example Supply Co\n"+ // line 3, missing columns
		"G-3,Example Supply Co,31/31/2026,10.00\n"+ // line 4, bad date
		"G-4,Example Supply Co,2026-01-01,ten\n"+ // line 5, bad amount
		",Example Supply Co,2026-01-01,10.00\n"+ // line 6, no invoice number
		"G-5,Example Supply Co,2026-01-01,\"1,23.4\"\n"+ // line 7, bad amount
		"G-6,Example Supply Co,,10.00\n"+ // line 8, no date
		"G-7,Example Supply Co,2026-01-01,10.00\n") // line 9, good
	if got, want := numbers(p.Overdue), []string{"G-1", "G-7"}; !sameStrings(got, want) {
		t.Errorf("overdue = %v, want %v", got, want)
	}
	want := []struct {
		line int
		word string
	}{{3, "missing"}, {4, "date"}, {5, "amount"}, {6, "invoice"}, {7, "amount"}, {8, "date"}}
	if len(p.Skipped) != len(want) {
		t.Fatalf("skipped = %+v, want %d rows", p.Skipped, len(want))
	}
	for i, w := range want {
		s := p.Skipped[i]
		if s.Line != w.line {
			t.Errorf("skipped[%d] line = %d, want %d", i, s.Line, w.line)
		}
		if !strings.Contains(strings.ToLower(s.Reason), w.word) {
			t.Errorf("skipped[%d] reason = %q, want it to mention %q", i, s.Reason, w.word)
		}
	}
	if p.Rows != 8 {
		t.Errorf("rows = %d, want 8", p.Rows)
	}
}

func TestRowOneColumnShortIsSkipped(t *testing.T) {
	p := pick(t, header+
		"H-1,Example Supply Co,2026-01-01\n"+ // line 2, no amount column at all
		"H-2,Example Supply Co,2026-01-01,10.00\n")
	if got := numbers(p.Overdue); !sameStrings(got, []string{"H-2"}) {
		t.Errorf("overdue = %v, want [H-2]", got)
	}
	if len(p.Skipped) != 1 || p.Skipped[0].Line != 2 || !strings.Contains(p.Skipped[0].Reason, "missing") {
		t.Errorf("skipped = %+v, want line 2 missing columns", p.Skipped)
	}
}

func TestDuplicateInvoiceIsSkipped(t *testing.T) {
	p := pick(t, header+
		"X-1,Example Supply Co,2026-01-01,10.00\n"+
		"X-1,Example Supply Co,2026-01-01,10.00\n")
	if len(p.Overdue) != 1 {
		t.Errorf("overdue = %v, want one", numbers(p.Overdue))
	}
	if len(p.Skipped) != 1 || p.Skipped[0].Line != 3 {
		t.Errorf("skipped = %+v, want line 3", p.Skipped)
	}
}

func TestPaidRowsAreNotOverdue(t *testing.T) {
	p := pick(t, header+
		"P-1,Example Supply Co,2026-01-01,0\n"+
		"P-2,Example Supply Co,2026-01-01,0.00\n"+
		"P-3,Example Supply Co,2026-01-01,-5.00\n"+
		"P-4,Example Supply Co,2026-01-01,$0.01\n")
	if got, want := numbers(p.Overdue), []string{"P-4"}; !sameStrings(got, want) {
		t.Errorf("overdue = %v, want %v", got, want)
	}
	if p.Paid != 3 {
		t.Errorf("paid = %d, want 3", p.Paid)
	}
	if len(p.Skipped) != 0 {
		t.Errorf("skipped = %+v, want none", p.Skipped)
	}
}

func TestEmptyFile(t *testing.T) {
	for _, in := range []string{"", "\n\n"} {
		_, err := PickOverdue(strings.NewReader(in), testSettings(t), today)
		if !errors.Is(err, ErrEmptyFile) {
			t.Errorf("input %q: err = %v, want ErrEmptyFile", in, err)
		}
	}
}

func TestHeaderOnly(t *testing.T) {
	p := pick(t, header)
	if len(p.Overdue) != 0 || len(p.Skipped) != 0 || p.Rows != 0 {
		t.Errorf("got %+v, want nothing", p)
	}
}

func TestMissingHeaderColumn(t *testing.T) {
	_, err := PickOverdue(strings.NewReader("Invoice,Customer,Amount due\nA,B,1.00\n"), testSettings(t), today)
	if err == nil {
		t.Fatal("err = nil, want an error naming the missing column")
	}
	if !strings.Contains(err.Error(), "Due date") {
		t.Errorf("err = %q, want it to name Due date", err)
	}
	if errors.Is(err, ErrEmptyFile) {
		t.Error("a missing column is not an empty file")
	}
}

func TestHeaderInAnotherOrder(t *testing.T) {
	p := pick(t, "Amount due,Notes,Due date,Customer,Invoice\n"+
		"\"$2,500.00\",call first,2026-10-01,Example Supply Co,O-1\n")
	if len(p.Overdue) != 1 {
		t.Fatalf("overdue = %v, skipped = %+v, want one", numbers(p.Overdue), p.Skipped)
	}
	inv := p.Overdue[0]
	if inv.Number != "O-1" || inv.Customer != "Example Supply Co" || inv.AmountCents != 250000 {
		t.Errorf("got %+v", inv)
	}
}

func TestHeaderCaseAndSpaces(t *testing.T) {
	p := pick(t, " invoice ,CUSTOMER, Due Date ,amount due\nC-1,Example Supply Co,2026-01-01,1.00\n")
	if got := numbers(p.Overdue); !sameStrings(got, []string{"C-1"}) {
		t.Errorf("overdue = %v, want [C-1]", got)
	}
}

// bom is the UTF-8 byte order mark that Excel puts at the start of a CSV.
const bom = "\xEF\xBB\xBF"

func TestByteOrderMark(t *testing.T) {
	p := pick(t, bom+header+"BOM-1,Example Supply Co,2026-01-01,1.00\n")
	if got := numbers(p.Overdue); !sameStrings(got, []string{"BOM-1"}) {
		t.Errorf("overdue = %v, want [BOM-1]", got)
	}
}

func TestOverdueSortedMostLateFirst(t *testing.T) {
	p := pick(t, header+
		"S-1,Example Supply Co,2026-11-01,1.00\n"+
		"S-2,Example Supply Co,2026-09-01,1.00\n"+
		"S-3,Example Supply Co,2026-12-01,1.00\n")
	if got, want := numbers(p.Overdue), []string{"S-2", "S-1", "S-3"}; !sameStrings(got, want) {
		t.Errorf("order = %v, want %v", got, want)
	}
}
