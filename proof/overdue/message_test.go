package main

import (
	"fmt"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestFormatMoney(t *testing.T) {
	cases := map[int64]string{
		0:         "$0.00",
		5:         "$0.05",
		100:       "$1.00",
		123450:    "$1,234.50",
		99999999:  "$999,999.99",
		123456789: "$1,234,567.89",
	}
	for cents, want := range cases {
		if got := formatMoney(cents, "$"); got != want {
			t.Errorf("formatMoney(%d) = %q, want %q", cents, got, want)
		}
	}
}

func TestBuildMessageExact(t *testing.T) {
	p := pick(t, header+
		"INV-2,Sample Parts Co,2026-12-05,100\n"+
		"INV-1,Example Supply Co,2026-11-01,\"$1,234.50\"\n")
	got := BuildMessage(testSettings(t), p, today)
	want := "Overdue invoices: 2 past due, $1,334.50 in total.\n" +
		"Checked on December 6, 2026.\n" +
		"\n" +
		"- INV-1 · Example Supply Co · $1,234.50 · due Nov 1, 2026 · 35 days late\n" +
		"- INV-2 · Sample Parts Co · $100.00 · due Dec 5, 2026 · 1 day late"
	if got != want {
		t.Errorf("message:\n%s\n\nwant:\n%s", got, want)
	}
}

func TestBuildMessageLongListIsCapped(t *testing.T) {
	var b strings.Builder
	b.WriteString(header)
	for i := 0; i < 200; i++ {
		fmt.Fprintf(&b, "L-%03d,Example Supply Co with a fairly long name,2026-01-01,1.00\n", i)
	}
	p := pick(t, b.String())
	msg := BuildMessage(testSettings(t), p, today)
	if n := utf8.RuneCountInString(msg); n > messageLimit {
		t.Fatalf("message is %d characters, limit %d", n, messageLimit)
	}
	if messageLimit > 2000 {
		t.Fatalf("messageLimit %d is over the Discord limit of 2000", messageLimit)
	}
	shown := 0
	for _, line := range strings.Split(msg, "\n") {
		if strings.HasPrefix(line, "- L-") {
			shown++
		}
	}
	if shown == 0 || shown == 200 {
		t.Fatalf("shown %d lines, want some but not all", shown)
	}
	if !strings.HasSuffix(msg, fmt.Sprintf("And %d more.", 200-shown)) {
		t.Errorf("message does not end with the count of the rest:\n%s", msg[len(msg)-80:])
	}
	if !strings.HasPrefix(msg, "Overdue invoices: 200 past due, $200.00 in total.") {
		t.Errorf("first line counts the whole list, got %q", strings.SplitN(msg, "\n", 2)[0])
	}
}

// Whatever the line lengths, the capped message plus its closing count stays
// under the limit.
func TestMessageCapHoldsForAnyLineLength(t *testing.T) {
	for n := 1; n <= 40; n++ {
		var b strings.Builder
		b.WriteString(header)
		for i := 0; i < 60; i++ {
			fmt.Fprintf(&b, "W-%03d,%s,2026-01-01,1.00\n", i, strings.Repeat("x", n))
		}
		msg := BuildMessage(testSettings(t), pick(t, b.String()), today)
		if c := utf8.RuneCountInString(msg); c > messageLimit {
			t.Errorf("name length %d: message is %d characters, limit %d", n, c, messageLimit)
		}
	}
}

func TestLongCustomerNameIsShortened(t *testing.T) {
	long := strings.Repeat("Example ", 20)
	p := pick(t, header+"N-1,"+long+",2026-01-01,1.00\n")
	msg := BuildMessage(testSettings(t), p, today)
	if strings.Contains(msg, long) {
		t.Error("the full long name is in the message")
	}
	if !strings.Contains(msg, "…") {
		t.Error("a shortened name ends in an ellipsis")
	}
}

func TestFingerprint(t *testing.T) {
	inv := func(num, cust string, cents int64) Invoice {
		return Invoice{Number: num, Customer: cust, AmountCents: cents, Due: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)}
	}
	a := []Invoice{inv("1", "Example Supply Co", 100), inv("2", "Sample Parts Co", 200)}
	reordered := []Invoice{a[1], a[0]}
	if Fingerprint(a) != Fingerprint(reordered) {
		t.Error("order changed the fingerprint")
	}
	if len(Fingerprint(a)) < 16 {
		t.Errorf("fingerprint %q is too short", Fingerprint(a))
	}
	renamed := []Invoice{inv("1", "Another Name Co", 100), a[1]}
	if Fingerprint(a) != Fingerprint(renamed) {
		t.Error("the customer name changed the fingerprint, only numbers and amounts count")
	}
	for name, other := range map[string][]Invoice{
		"amount":   {inv("1", "Example Supply Co", 101), a[1]},
		"number":   {inv("3", "Example Supply Co", 100), a[1]},
		"one gone": {a[0]},
		"one more": {a[0], a[1], inv("3", "x", 1)},
	} {
		if Fingerprint(other) == Fingerprint(a) {
			t.Errorf("a changed %s left the fingerprint the same", name)
		}
	}
	// "1" and 23 cents must not run together into the same thing as "12" and 3 cents.
	if Fingerprint([]Invoice{inv("1", "x", 23)}) == Fingerprint([]Invoice{inv("12", "x", 3)}) {
		t.Error("fields run together in the fingerprint")
	}
}
