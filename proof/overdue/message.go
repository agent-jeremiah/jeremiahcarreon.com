package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// messageLimit keeps every message under Discord's 2,000 character cap,
// the smallest of the three services. A longer list names the most late
// invoices and counts the rest.
const messageLimit = 1900

// sizeOf counts a piece of the message as Discord gets it, with its
// escapes, since that is the longest form any service is sent.
func sizeOf(s string) int {
	return utf8.RuneCountInString(discordEscape(s))
}

// BuildMessage writes the exact text the page shows and the send posts.
func BuildMessage(s Settings, p Pick, today time.Time) string {
	n := len(p.Overdue)
	head := fmt.Sprintf("%s: %d past due, %s in total.\nChecked on %s.\n",
		s.Name, n, formatMoney(p.TotalCents(), s.Currency), today.Format("January 2, 2006"))

	var b strings.Builder
	b.WriteString(head)
	size := sizeOf(head)
	for i, inv := range p.Overdue {
		line := "\n" + invoiceLine(s, inv)
		rest := n - i - 1
		room := messageLimit - size - sizeOf(line)
		if rest > 0 {
			// Keep space for the closing count in case a later line does not fit.
			room -= sizeOf(moreLine(rest))
		}
		if room < 0 {
			b.WriteString(moreLine(n - i))
			break
		}
		b.WriteString(line)
		size += sizeOf(line)
	}
	return b.String()
}

func moreLine(n int) string {
	return fmt.Sprintf("\n\nAnd %d more.", n)
}

func invoiceLine(s Settings, inv Invoice) string {
	parts := []string{"- " + clip(inv.Number, 40)}
	if inv.Customer != "" {
		parts = append(parts, clip(inv.Customer, 40))
	}
	late := "1 day late"
	if inv.DaysLate != 1 {
		late = strconv.Itoa(inv.DaysLate) + " days late"
	}
	parts = append(parts, formatMoney(inv.AmountCents, s.Currency), "due "+inv.Due.Format("Jan 2, 2006"), late)
	return strings.Join(parts, " · ")
}

// formatMoney writes cents as $1,234.50.
func formatMoney(cents int64, symbol string) string {
	sign := ""
	if cents < 0 {
		sign, cents = "-", -cents
	}
	whole := strconv.FormatInt(cents/100, 10)
	var b strings.Builder
	for i, c := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(c)
	}
	return fmt.Sprintf("%s%s%s.%02d", sign, symbol, b.String(), cents%100)
}

// Fingerprint names a list by its invoice numbers and amounts, in any order.
// The run log keeps it, so the program can tell when the same list was sent.
func Fingerprint(invs []Invoice) string {
	keys := make([]string, len(invs))
	for i, inv := range invs {
		// The length prefix keeps "1" + 23 apart from "12" + 3.
		keys[i] = fmt.Sprintf("%d:%s=%d", len(inv.Number), inv.Number, inv.AmountCents)
	}
	sort.Strings(keys)
	sum := sha256.Sum256([]byte(strings.Join(keys, "\n")))
	return hex.EncodeToString(sum[:8])
}
