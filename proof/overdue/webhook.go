package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

// Kind is the chat service a webhook belongs to.
type Kind string

const (
	KindSlack   Kind = "Slack"
	KindDiscord Kind = "Discord"
	KindTeams   Kind = "Teams"
)

// Webhook is a checked chat address. URL is a secret. It is saved to the
// person's own config folder and sent to the chat service, and nowhere else.
// Show it with Masked.
type Webhook struct {
	Kind Kind
	URL  string
}

// Masked shows the kind and the last 4 characters, never the whole address.
func (w Webhook) Masked() string {
	r := []rune(w.URL)
	if len(r) > 4 {
		r = r[len(r)-4:]
	}
	return fmt.Sprintf("%s webhook ending in …%s", w.Kind, string(r))
}

const maxWebhookLength = 4096

var (
	errNotWebhook = errors.New("That does not look like a Slack, Teams, or Discord webhook address. Copy the whole address again from your chat app.")
	errNotHTTPS   = errors.New("The address must start with https://. Copy the whole address again from your chat app.")
	errOldTeams   = errors.New("That is an old Teams address. Microsoft retired those. Make a new one with the Workflows app in Teams and paste that.")
	errSlackFlow  = errors.New("That is a Slack workflow address. This program needs an incoming webhook address, which starts with https://hooks.slack.com/services/.")
)

// Slack incoming webhooks look like https://hooks.slack.com/services/T000/B000/XXXX.
// Source: https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/
var slackPathRe = regexp.MustCompile(`^/services/[^/]+/[^/]+/[^/]+$`)

// Discord webhooks look like https://discord.com/api/webhooks/{id}/{token}.
// Source: https://docs.discord.com/developers/resources/webhook#execute-webhook
var discordPathRe = regexp.MustCompile(`^/api/webhooks/[0-9]+/[A-Za-z0-9_-]+/?$`)

// Teams: Office 365 connector webhooks (outlook.office.com, *.webhook.office.com)
// were retired. Microsoft says to use the Workflows app and its "When a Teams
// webhook request is received" trigger instead.
// Source: https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook
// (updated 28 October 2026: "Office 365 Connectors in Teams, including
// connector-based Incoming Webhooks, were retired in May 2026.")
//
// Workflows webhook URLs on logic.azure.com stopped working on 30 November
// 2025. The new ones are on <environment>.environment.api.powerplatform.com
// under /powerautomate/automations/direct/, and since 2 June 2026 they may
// carry a scale unit such as /direct/cu/20/workflows/...
// Source: https://learn.microsoft.com/en-us/troubleshoot/power-platform/power-automate/flow-run-issues/triggers-troubleshoot
// (sections "Changes to HTTP or Teams Webhook trigger flows on Logic Apps
// environment architecture" and "Update to HTTP or Teams Webhook trigger flow URL")
const teamsHostSuffix = ".environment.api.powerplatform.com"

var teamsPathRe = regexp.MustCompile(`^/powerautomate/automations/direct/([^/]+/)*workflows/[^/]+/triggers/[^/]+/paths/invoke/?$`)

// ParseWebhook checks a pasted chat address and says which service it is for.
// Error text never repeats the address.
//
// allowLoopback is the test seam. When true, an http address on 127.0.0.1
// passes the host check, so tests can send to a local fake. Only tests set it.
// The page has no way to turn it on.
func ParseWebhook(raw string, allowLoopback bool) (Webhook, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return Webhook{}, errors.New("Paste the chat address first.")
	}
	if len(raw) > maxWebhookLength {
		return Webhook{}, errNotWebhook
	}
	u, err := url.Parse(raw)
	if err != nil || u.Opaque != "" || u.Host == "" || u.User != nil {
		return Webhook{}, errNotWebhook
	}
	host := strings.ToLower(u.Hostname())
	loopback := allowLoopback && u.Scheme == "http" && host == "127.0.0.1"

	if !loopback {
		if host == "outlook.office.com" || strings.HasSuffix(host, ".webhook.office.com") || strings.HasSuffix(host, ".logic.azure.com") {
			return Webhook{}, errOldTeams
		}
		if u.Scheme != "https" {
			return Webhook{}, errNotHTTPS
		}
		if p := u.Port(); p != "" && p != "443" {
			return Webhook{}, errNotWebhook
		}
	}

	switch {
	case (loopback || host == "hooks.slack.com") && slackPathRe.MatchString(u.Path):
		return Webhook{KindSlack, raw}, nil
	case !loopback && host == "hooks.slack.com" && strings.HasPrefix(u.Path, "/triggers/"):
		return Webhook{}, errSlackFlow
	case (loopback || host == "discord.com" || host == "discordapp.com") && discordPathRe.MatchString(u.Path):
		return Webhook{KindDiscord, raw}, nil
	case (loopback || isTeamsHost(host)) && teamsPathRe.MatchString(u.Path):
		return Webhook{KindTeams, raw}, nil
	}
	return Webhook{}, errNotWebhook
}

func isTeamsHost(host string) bool {
	return strings.HasSuffix(host, teamsHostSuffix) && len(host) > len(teamsHostSuffix)
}

// body is the JSON each service expects. The whole message goes as plain
// text, so nothing from the invoice file can mention, link, or format.
func (w Webhook) body(text string) ([]byte, error) {
	switch w.Kind {
	case KindSlack:
		// &, <, and > are escaped, or Slack may read them as links and
		// mentions. mrkdwn false keeps *bold* and the rest as typed. parse
		// none stops Slack turning addresses into links and @names into
		// mentions. link_names is left out, so it stays off.
		// Source: https://docs.slack.dev/messaging/formatting-message-text/
		// ("Escaping text", "Disabling formatting", "Disabling automatic parsing")
		return json.Marshal(map[string]any{
			"text":   slackEscape(text),
			"mrkdwn": false,
			"parse":  "none",
		})
	case KindDiscord:
		// content is up to 2,000 characters. allowed_mentions with an empty
		// parse list stops a customer name like "@everyone" from pinging
		// anyone. discordEscape puts a backslash before every character
		// Discord reads as markup, so names cannot format or link.
		// Source: https://docs.discord.com/developers/resources/webhook#execute-webhook
		return json.Marshal(map[string]any{
			"content":          discordEscape(text),
			"allowed_mentions": map[string][]string{"parse": {}},
		})
	case KindTeams:
		// A Workflows webhook takes a message with one Adaptive Card
		// attachment. Each line is its own RichTextBlock with one TextRun.
		// Those read no Markdown, unlike a TextBlock. A mention needs an
		// entities list, and the card has none.
		// Source: https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook
		// ("Send a request to the webhook" and its C# and JavaScript examples)
		// Source: https://learn.microsoft.com/en-us/adaptive-cards/authoring-cards/text-features
		// ("RichTextBlock does not support markdown")
		var blocks []map[string]any
		gap := false
		for _, line := range strings.Split(text, "\n") {
			if strings.TrimSpace(line) == "" {
				gap = true
				continue
			}
			b := map[string]any{
				"type":    "RichTextBlock",
				"inlines": []map[string]any{{"type": "TextRun", "text": teamsDefuse(line)}},
			}
			if gap && len(blocks) > 0 {
				b["spacing"] = "Medium"
			}
			gap = false
			blocks = append(blocks, b)
		}
		return json.Marshal(map[string]any{
			"type": "message",
			"attachments": []map[string]any{{
				"contentType": "application/vnd.microsoft.card.adaptive",
				"content": map[string]any{
					"$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
					"type":    "AdaptiveCard",
					"version": "1.2",
					"body":    blocks,
				},
			}},
		})
	}
	return nil, errNotWebhook
}

func slackEscape(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;").Replace(s)
}

// discordSpecialChars are read by Discord as markup (* _ ~ ` | > # -),
// as links ([ ] ( ) and the : in https://), as mentions (< > @), or as
// emoji (:name:). A backslash before any of them shows it as typed.
const discordSpecialChars = "\\*_~`|<>[]():@#-"

func discordEscape(s string) string {
	var b strings.Builder
	for _, r := range s {
		if strings.ContainsRune(discordSpecialChars, r) {
			b.WriteByte('\\')
		}
		b.WriteRune(r)
	}
	return b.String()
}

// teamsDefuse puts a zero-width space after every {, so a card never reads
// {{DATE(...)}} or {{TIME(...)}} as a function. The text looks the same.
// Source: https://learn.microsoft.com/en-us/adaptive-cards/authoring-cards/text-features
// ("Date/Time formatting and localization")
func teamsDefuse(s string) string {
	return strings.ReplaceAll(s, "{", "{​")
}

// Sender posts messages. It has a timeout and never follows a redirect.
type Sender struct {
	client *http.Client
}

func NewSender(timeout time.Duration) *Sender {
	return &Sender{client: &http.Client{
		Timeout:   timeout,
		Transport: http.DefaultTransport.(*http.Transport).Clone(),
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}}
}

// shortCode matches the short error codes Slack sends back, such as
// no_service. Anything else in a reply body is not shown, since it could
// echo the address.
var shortCode = regexp.MustCompile(`^[a-z_]{3,40}$`)

// Send posts text to the webhook. Its errors are plain sentences written
// here. Go's own HTTP errors name the URL, so they are never passed on.
func (s *Sender) Send(ctx context.Context, w Webhook, text string) error {
	body, err := w.body(text)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.URL, bytes.NewReader(body))
	if err != nil {
		return errNotWebhook
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client.Do(req)
	if err != nil {
		var ne net.Error
		if errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &ne) && ne.Timeout()) {
			return errors.New("The chat service did not answer in time. Try again in a minute.")
		}
		return errors.New("Could not reach the chat service. Check that this computer is online, then try again.")
	}
	defer resp.Body.Close()
	reply, _ := io.ReadAll(io.LimitReader(resp.Body, 512))

	code := resp.StatusCode
	switch {
	case code >= 200 && code < 300:
		return nil
	case code >= 300 && code < 400:
		return fmt.Errorf("The chat service pointed somewhere else (code %d). The program does not follow that, so the message was not delivered. Check the address.", code)
	}
	if c := strings.TrimSpace(string(reply)); shortCode.MatchString(c) {
		return fmt.Errorf("The chat service refused the message (code %d, %s).", code, c)
	}
	return fmt.Errorf("The chat service refused the message (code %d).", code)
}
