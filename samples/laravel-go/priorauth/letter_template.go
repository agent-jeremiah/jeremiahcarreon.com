package priorauth

import (
	"fmt"
	"regexp"
	"strings"

	"app/data"
	"app/fields"
)

var blank = regexp.MustCompile(`\{([a-z_]+)\}`)

// Draft is a drafted letter, before it is saved.
type Draft struct {
	To      string
	Subject string
	Text    string
}

// DraftLetter fills each blank of data/letter.txt, such as {patient},
// with a picked value.
func DraftLetter(picked fields.List) (Draft, error) {
	var replace []string
	for _, match := range blank.FindAllStringSubmatch(data.Letter, -1) {
		value, ok := picked.Get(match[1])
		if !ok {
			return Draft{}, fmt.Errorf("the letter needs %s, and it was not picked", match[1])
		}
		replace = append(replace, match[0], value)
	}
	plan, _ := picked.Get("plan")
	requested, _ := picked.Get("requested")

	return Draft{
		To:      plan,
		Subject: "Prior authorization for " + requested,
		Text:    strings.NewReplacer(replace...).Replace(data.Letter),
	}, nil
}
