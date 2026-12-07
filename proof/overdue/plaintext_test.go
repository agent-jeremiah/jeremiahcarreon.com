package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"
)

// hostile is text an invoice file could hold, aimed at each chat service:
// mentions, links, formatting, a card date function, and an entity.
const hostile = "@everyone @here <!channel> <@123> <#456> [Pay here](https://pay.example) https://pay.example\n" +
	"*bold* _it_ ~gone~ `code` ||hidden|| :tada: {{DATE(2026-02-14T06:00:00Z, SHORT)}} &amp; \\*\n" +
	"> quote\n# Big\n-# small"

// Slack: the text is sent with formatting and automatic parsing off, and
// &, <, > escaped, so nothing in it can mention, link, or format.
// Source: https://docs.slack.dev/messaging/formatting-message-text/
// ("Escaping text", "Disabling formatting", "Disabling automatic parsing")
func TestSlackShowsFileTextAsPlainText(t *testing.T) {
	raw, err := Webhook{Kind: KindSlack}.body(hostile)
	if err != nil {
		t.Fatal(err)
	}
	var got map[string]any
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if got["mrkdwn"] != false {
		t.Errorf("mrkdwn = %v, want false so *bold* and the rest stay as typed", got["mrkdwn"])
	}
	if got["parse"] != "none" {
		t.Errorf("parse = %v, want none so addresses and @names are not turned into links or mentions", got["parse"])
	}
	if _, ok := got["link_names"]; ok {
		t.Error("link_names is set. It would turn @names into mentions.")
	}
	if _, ok := got["blocks"]; ok {
		t.Error("blocks are set. The text field alone must carry the message.")
	}
	text, _ := got["text"].(string)
	if strings.ContainsAny(text, "<>") {
		t.Errorf("text has a bare < or >, which Slack reads as a link or mention: %q", text)
	}
	unescaped := strings.NewReplacer("&lt;", "<", "&gt;", ">", "&amp;", "&").Replace(text)
	if unescaped != hostile {
		t.Errorf("after Slack decodes it, text = %q, want %q", unescaped, hostile)
	}
}

// discordSpecial are the characters Discord reads as markup, mentions,
// emoji, or the start of a link.
const discordSpecial = "\\*_~`|<>[]():@#-"

// Discord: every special character is escaped with a backslash, and
// allowed_mentions is empty, so nothing pings, links, or formats.
// Source: https://docs.discord.com/developers/resources/webhook#execute-webhook
func TestDiscordShowsFileTextAsPlainText(t *testing.T) {
	raw, err := Webhook{Kind: KindDiscord}.body(hostile)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Content         string                     `json:"content"`
		AllowedMentions map[string]json.RawMessage `json:"allowed_mentions"`
	}
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.AllowedMentions) != 1 || string(got.AllowedMentions["parse"]) != "[]" {
		t.Errorf("allowed_mentions = %s, want only an empty parse list", raw)
	}

	// Walk the content. A backslash starts a pair. Any other special
	// character standing alone means it was not escaped.
	var plain strings.Builder
	c := got.Content
	for i := 0; i < len(c); {
		r, size := utf8.DecodeRuneInString(c[i:])
		if r == '\\' {
			if i+1 >= len(c) {
				t.Fatalf("content ends in a lone backslash: %q", c)
			}
			next, nsize := utf8.DecodeRuneInString(c[i+1:])
			if !strings.ContainsRune(discordSpecial, next) {
				t.Errorf("backslash before %q, which needs no escape, at %d", next, i)
			}
			plain.WriteRune(next)
			i += 1 + nsize
			continue
		}
		if strings.ContainsRune(discordSpecial, r) {
			t.Errorf("unescaped %q at %d in %q", r, i, c)
		}
		plain.WriteRune(r)
		i += size
	}
	if plain.String() != hostile {
		t.Errorf("after Discord removes the escapes, content = %q, want %q", plain.String(), hostile)
	}
	// The walk above already found every bare @. These are the links and
	// mentions spelled out, as a second look.
	for _, link := range []string{"https://", "](", "<@", "<#", " @everyone", " @here"} {
		if strings.Contains(got.Content, link) {
			t.Errorf("content still has %q as Discord would read it", link)
		}
	}
}

// Teams: each line is a TextRun in a RichTextBlock. Those take no Markdown.
// A mention needs an entities list, and the card has none. The {{DATE()}}
// function is broken up so the card shows it as typed.
// Source: https://learn.microsoft.com/en-us/adaptive-cards/authoring-cards/text-features
// ("RichTextBlock does not support markdown")
func TestTeamsShowsFileTextAsPlainText(t *testing.T) {
	raw, err := Webhook{Kind: KindTeams}.body(hostile)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), `"TextBlock"`) {
		t.Error("the card has a TextBlock, which reads Markdown")
	}
	if strings.Contains(string(raw), "msteams") || strings.Contains(string(raw), "entities") {
		t.Error("the card carries Teams mention entities")
	}
	var got struct {
		Attachments []struct {
			Content struct {
				Version string `json:"version"`
				Body    []struct {
					Type    string `json:"type"`
					Inlines []struct {
						Type string `json:"type"`
						Text string `json:"text"`
					} `json:"inlines"`
				} `json:"body"`
			} `json:"content"`
		} `json:"attachments"`
	}
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Attachments) != 1 {
		t.Fatalf("attachments = %d, want 1", len(got.Attachments))
	}
	card := got.Attachments[0].Content
	if card.Version < "1.2" {
		t.Errorf("card version %q is older than 1.2, the first with RichTextBlock", card.Version)
	}
	var lines []string
	for _, b := range card.Body {
		if b.Type != "RichTextBlock" || len(b.Inlines) != 1 || b.Inlines[0].Type != "TextRun" {
			t.Fatalf("block = %+v, want a RichTextBlock with one TextRun", b)
		}
		text := b.Inlines[0].Text
		if strings.Contains(text, "{{") {
			t.Errorf("a line still holds {{, which a card reads as a date function: %q", text)
		}
		lines = append(lines, strings.ReplaceAll(text, "\u200b", ""))
	}
	if got, want := strings.Join(lines, "\n"), hostile; got != want {
		t.Errorf("lines = %q, want %q", got, want)
	}
}

// The escapes make a Discord message longer. A list full of special
// characters must still fit Discord's 2,000 character cap.
func TestDiscordCapHoldsAfterEscaping(t *testing.T) {
	for _, name := range []string{"*", "<@1>", "[x](y)", strings.Repeat("_", 40)} {
		var b strings.Builder
		b.WriteString(header)
		for i := 0; i < 80; i++ {
			fmt.Fprintf(&b, "W-%03d,\"%s\",2026-01-01,1.00\n", i, name)
		}
		msg := BuildMessage(testSettings(t), pick(t, b.String()), today)
		raw, err := Webhook{Kind: KindDiscord}.body(msg)
		if err != nil {
			t.Fatal(err)
		}
		var got struct {
			Content string `json:"content"`
		}
		json.Unmarshal(raw, &got)
		if n := utf8.RuneCountInString(got.Content); n > 2000 {
			t.Errorf("customer %q: Discord content is %d characters, over 2,000", name, n)
		}
		if !strings.Contains(msg, "And ") {
			t.Errorf("customer %q: the list of 80 was not cut short", name)
		}
	}
}

// A value from the file stays on its own line. A line break or a control
// character inside a quoted field could start a heading or a quote in chat.
func TestFileValuesAreOneLine(t *testing.T) {
	p := pick(t, header+
		"\"L-1\nX\",\"Example\nSupply\",2026-01-01,1.00\n"+
		"L-2,\"Tab\there\",2026-01-01,1.00\n"+
		"L-3,\"Back\u202ewards\",2026-01-01,1.00\n"+
		"L-4,\"Carriage\r\n> quote\",2026-01-01,1.00\n")
	want := map[string]string{"L-1 X": "Example Supply", "L-2": "Tab here", "L-3": "Backwards", "L-4": "Carriage > quote"}
	if len(p.Overdue) != len(want) {
		t.Fatalf("overdue = %+v, want %d rows", p.Overdue, len(want))
	}
	for _, inv := range p.Overdue {
		w, ok := want[inv.Number]
		if !ok {
			t.Errorf("invoice number %q, want one of the cleaned numbers", inv.Number)
			continue
		}
		if inv.Customer != w {
			t.Errorf("%s customer = %q, want %q", inv.Number, inv.Customer, w)
		}
	}
	msg := BuildMessage(testSettings(t), p, today)
	// Two line breaks in the heading, then one before each invoice.
	if strings.Count(msg, "\n") != 2+len(want) {
		t.Errorf("message has extra line breaks:\n%s", msg)
	}
}
