package main

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

const (
	slackPath   = "/services/T0001/B0002/SecretPartXYZ1"
	discordPath = "/api/webhooks/123456/SecretTokenAbc9"
	teamsPath   = "/powerautomate/automations/direct/workflows/abc123/triggers/manual/paths/invoke?api-version=1&sig=SecretSig7777"
)

// secrets are the parts of the fake addresses that must never be shown,
// logged, or put in an error.
var secrets = []string{"SecretPartXYZ1", "SecretTokenAbc9", "SecretSig7777"}

// fake is a local chat service on 127.0.0.1 that records what it gets.
type fake struct {
	srv *httptest.Server

	mu     sync.Mutex
	hits   int
	bodies [][]byte
	ctypes []string
	method []string
}

func newFake(t *testing.T, reply func(w http.ResponseWriter, r *http.Request)) *fake {
	t.Helper()
	f := &fake{}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		f.mu.Lock()
		f.hits++
		f.bodies = append(f.bodies, body)
		f.ctypes = append(f.ctypes, r.Header.Get("Content-Type"))
		f.method = append(f.method, r.Method)
		f.mu.Unlock()
		if reply != nil {
			reply(w, r)
		}
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fake) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.hits
}

func (f *fake) last(t *testing.T) []byte {
	t.Helper()
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.bodies) == 0 {
		t.Fatal("the fake got no request")
	}
	return f.bodies[len(f.bodies)-1]
}

func status(code int) func(http.ResponseWriter, *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(code) }
}

func loopbackHook(t *testing.T, f *fake, path string) Webhook {
	t.Helper()
	w, err := ParseWebhook(f.srv.URL+path, true)
	if err != nil {
		t.Fatalf("ParseWebhook with the test seam: %v", err)
	}
	return w
}

func TestParseWebhookAccepts(t *testing.T) {
	cases := map[string]Kind{
		"https://hooks.slack.com/services/T000/B000/XXXX":      KindSlack,
		"  https://hooks.slack.com/services/T000/B000/XXXX \n": KindSlack,
		"https://HOOKS.SLACK.COM/services/T000/B000/XXXX":      KindSlack,
		"https://discord.com/api/webhooks/123/abc":             KindDiscord,
		"https://discordapp.com/api/webhooks/123/abc":          KindDiscord,
		"https://default1234.ab.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/abc/triggers/manual/paths/invoke?api-version=1&sp=%2Ftriggers%2Fmanual%2Frun&sv=1.0&sig=zz": KindTeams,
		"https://x.environment.api.powerplatform.com/powerautomate/automations/direct/cu/20/workflows/abc/triggers/manual/paths/invoke?sig=a":                                                                KindTeams,
	}
	for in, want := range cases {
		w, err := ParseWebhook(in, false)
		if err != nil {
			t.Errorf("ParseWebhook(%q) error: %v", in, err)
			continue
		}
		if w.Kind != want {
			t.Errorf("ParseWebhook(%q) kind = %v, want %v", in, w.Kind, want)
		}
		if w.URL != strings.TrimSpace(in) {
			t.Errorf("ParseWebhook(%q) URL = %q, want the trimmed input", in, w.URL)
		}
	}
}

func TestParseWebhookRejects(t *testing.T) {
	cases := []string{
		"",
		"not an address",
		"javascript:alert(1)",
		"ftp://hooks.slack.com/services/T/B/X",
		"http://hooks.slack.com/services/T/B/X",
		"https://hooks.slack.com.evil.example/services/T/B/X",
		"https://evil.example/hooks.slack.com/services/T/B/X",
		"https://hooks.slack.com@evil.example/services/T/B/X",
		"https://user:pw@hooks.slack.com/services/T/B/X",
		"https://hooks.slack.com:8443/services/T/B/X",
		"https://hooks.slack.com/triggers/T/B/X",
		"https://hooks.slack.com/services/",
		"https://discord.com/channels/1/2",
		"https://discord.com/api/webhooks/",
		"https://discord.com.evil.example/api/webhooks/1/x",
		"https://evildiscord.com/api/webhooks/1/x",
		"https://prod-01.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?sig=x",
		"https://outlook.office.com/webhook/abc",
		"https://example.webhook.office.com/webhookb2/abc",
		"https://environment.api.powerplatform.com.evil.example/powerautomate/automations/direct/workflows/a",
		"https://x.environment.api.powerplatform.com.evil.example/powerautomate/automations/direct/workflows/a/triggers/manual/paths/invoke",
		"https://x.environment.api.powerplatform.com/other/path",
		"https://x.environment.api.powerplatform.com/powerautomate/automations/direct/",
		"http://127.0.0.1:1234/services/T/B/X",
		"https://127.0.0.1/services/T/B/X",
		"https://hooks.slack.com/services/T/B/" + strings.Repeat("x", 5000),
	}
	for _, in := range cases {
		w, err := ParseWebhook(in, false)
		if err == nil {
			t.Errorf("ParseWebhook(%q) = %+v, want an error", in, w)
			continue
		}
		if strings.Contains(err.Error(), "evil") || (len(in) > 12 && strings.Contains(err.Error(), in)) {
			t.Errorf("error for %q echoes the address: %q", in, err)
		}
	}
}

func TestLoopbackOnlyThroughTheSeam(t *testing.T) {
	in := "http://127.0.0.1:1234/services/T/B/X"
	if _, err := ParseWebhook(in, false); err == nil {
		t.Error("a loopback http address passed without the seam")
	}
	w, err := ParseWebhook(in, true)
	if err != nil || w.Kind != KindSlack {
		t.Errorf("with the seam: %+v, %v, want a Slack webhook", w, err)
	}
	// A private address that is not loopback, built here so no address
	// is written out in the test.
	private := net.IPv4(10, 0, 0, 1).String()
	for _, other := range []string{
		"http://" + private + "/services/T/B/X",
		"http://localhost:1234/services/T/B/X",
		"http://127.0.0.1:1234/somewhere/else",
	} {
		if _, err := ParseWebhook(other, true); err == nil {
			t.Errorf("seam let %q through", other)
		}
	}
}

func TestMasked(t *testing.T) {
	cases := map[Webhook]string{
		{Kind: KindSlack, URL: "https://hooks.slack.com" + slackPath}:                     "Slack webhook ending in …XYZ1",
		{Kind: KindDiscord, URL: "https://discord.com" + discordPath}:                     "Discord webhook ending in …Abc9",
		{Kind: KindTeams, URL: "https://x.environment.api.powerplatform.com" + teamsPath}: "Teams webhook ending in …7777",
	}
	for w, want := range cases {
		if got := w.Masked(); got != want {
			t.Errorf("Masked() = %q, want %q", got, want)
		}
	}
}

const tricky = "Line one & <two>\n\n- three"

func TestSendSlackBody(t *testing.T) {
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok") })
	if err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, slackPath), tricky); err != nil {
		t.Fatalf("Send: %v", err)
	}
	var got map[string]any
	if err := json.Unmarshal(f.last(t), &got); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	// Slack wants &, < and > escaped in text.
	want := "Line one &amp; &lt;two&gt;\n\n- three"
	// The other fields are checked in TestSlackShowsFileTextAsPlainText.
	if got["text"] != want {
		t.Errorf("body = %v, want text %q", got, want)
	}
	checkPostJSON(t, f)
}

func TestSendDiscordBody(t *testing.T) {
	f := newFake(t, status(http.StatusNoContent))
	if err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, discordPath), tricky); err != nil {
		t.Fatalf("Send: %v", err)
	}
	var got struct {
		Content         string `json:"content"`
		AllowedMentions *struct {
			Parse []string `json:"parse"`
		} `json:"allowed_mentions"`
	}
	if err := json.Unmarshal(f.last(t), &got); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	// Discord's special characters are escaped. TestDiscordShowsFileTextAsPlainText
	// checks every one.
	if want := "Line one & \\<two\\>\n\n\\- three"; got.Content != want {
		t.Errorf("content = %q, want %q", got.Content, want)
	}
	if got.AllowedMentions == nil || got.AllowedMentions.Parse == nil || len(got.AllowedMentions.Parse) != 0 {
		t.Errorf("allowed_mentions = %+v, want parse: [] so no one is pinged", got.AllowedMentions)
	}
	checkPostJSON(t, f)
}

func TestSendTeamsBody(t *testing.T) {
	f := newFake(t, status(http.StatusAccepted))
	if err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, teamsPath), tricky); err != nil {
		t.Fatalf("Send: %v", err)
	}
	var got struct {
		Type        string `json:"type"`
		Attachments []struct {
			ContentType string `json:"contentType"`
			Content     struct {
				Schema  string `json:"$schema"`
				Type    string `json:"type"`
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
	if err := json.Unmarshal(f.last(t), &got); err != nil {
		t.Fatalf("body is not JSON: %v", err)
	}
	if got.Type != "message" || len(got.Attachments) != 1 {
		t.Fatalf("envelope = %+v, want one attachment in a message", got)
	}
	a := got.Attachments[0]
	if a.ContentType != "application/vnd.microsoft.card.adaptive" || a.Content.Type != "AdaptiveCard" || a.Content.Version == "" {
		t.Errorf("attachment = %+v, want an Adaptive Card", a)
	}
	var texts []string
	for _, b := range a.Content.Body {
		// A RichTextBlock wraps by itself and reads no Markdown.
		if b.Type != "RichTextBlock" || len(b.Inlines) != 1 || b.Inlines[0].Type != "TextRun" {
			t.Fatalf("block %+v, want a RichTextBlock with one TextRun", b)
		}
		texts = append(texts, b.Inlines[0].Text)
	}
	if got, want := strings.Join(texts, "|"), "Line one & <two>|- three"; got != want {
		t.Errorf("text blocks = %q, want %q", got, want)
	}
	checkPostJSON(t, f)
}

func checkPostJSON(t *testing.T, f *fake) {
	t.Helper()
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.method[0] != http.MethodPost {
		t.Errorf("method = %s, want POST", f.method[0])
	}
	if !strings.HasPrefix(f.ctypes[0], "application/json") {
		t.Errorf("content type = %q, want application/json", f.ctypes[0])
	}
}

func TestSendReportsErrorStatus(t *testing.T) {
	for _, code := range []int{400, 403, 404, 429, 500, 503} {
		f := newFake(t, status(code))
		err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, slackPath), "hi")
		if err == nil {
			t.Errorf("status %d: err = nil, want a failure", code)
			continue
		}
		if !strings.Contains(err.Error(), strconv.Itoa(code)) {
			t.Errorf("status %d: error %q does not say the code", code, err)
		}
	}
	for _, code := range []int{200, 202, 204} {
		f := newFake(t, status(code))
		if err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, slackPath), "hi"); err != nil {
			t.Errorf("status %d: err = %v, want success", code, err)
		}
	}
}

func TestSlackErrorCodeIsShown(t *testing.T) {
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		io.WriteString(w, "no_service")
	})
	err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, slackPath), "hi")
	if err == nil || !strings.Contains(err.Error(), "no_service") {
		t.Errorf("err = %v, want it to carry the service's short error code", err)
	}
}

func TestSendDoesNotFollowRedirects(t *testing.T) {
	for _, code := range []int{http.StatusFound, http.StatusTemporaryRedirect, http.StatusPermanentRedirect} {
		landed := 0
		var mu sync.Mutex
		f := newFake(t, func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/landed" {
				mu.Lock()
				landed++
				mu.Unlock()
				return
			}
			http.Redirect(w, r, "/landed", code)
		})
		err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, slackPath), "hi")
		if err == nil {
			t.Errorf("redirect %d: err = nil, want a failure", code)
		}
		mu.Lock()
		if landed != 0 {
			t.Errorf("redirect %d was followed", code)
		}
		mu.Unlock()
		if f.count() != 1 {
			t.Errorf("redirect %d: fake got %d requests, want 1", code, f.count())
		}
	}
}

func TestSendTimesOut(t *testing.T) {
	release := make(chan struct{})
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) { <-release })
	t.Cleanup(func() { close(release) }) // runs before the fake closes
	start := time.Now()
	err := NewSender(200*time.Millisecond).Send(context.Background(), loopbackHook(t, f, slackPath), "hi")
	if err == nil {
		t.Fatal("err = nil, want a timeout")
	}
	if d := time.Since(start); d > 3*time.Second {
		t.Errorf("took %v, want about 200ms", d)
	}
	if !strings.Contains(err.Error(), "did not answer in time") {
		t.Errorf("err = %q, want it to say the service did not answer in time", err)
	}
	assertNoSecret(t, "timeout error", err.Error(), f.srv.URL)
}

func TestSendErrorsNeverContainTheAddress(t *testing.T) {
	// A failing service that echoes the address back in its body.
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		io.WriteString(w, "bad hook "+r.URL.String())
	})
	for _, p := range []string{slackPath, discordPath, teamsPath} {
		err := NewSender(5*time.Second).Send(context.Background(), loopbackHook(t, f, p), "hi")
		if err == nil {
			t.Fatal("err = nil, want a failure")
		}
		assertNoSecret(t, "status error", err.Error(), f.srv.URL)
	}

	// A service that is not there. Go's own error for this names the URL.
	gone := newFake(t, nil)
	hook := loopbackHook(t, gone, slackPath)
	gone.srv.Close()
	err := NewSender(5*time.Second).Send(context.Background(), hook, "hi")
	if err == nil {
		t.Fatal("err = nil, want a failure")
	}
	assertNoSecret(t, "connection error", err.Error(), gone.srv.URL)
}

func assertNoSecret(t *testing.T, where, text, base string) {
	t.Helper()
	for _, s := range secrets {
		if strings.Contains(text, s) {
			t.Errorf("%s contains the secret %q: %q", where, s, text)
		}
	}
	if base != "" && strings.Contains(text, base+"/") {
		t.Errorf("%s contains the address: %q", where, text)
	}
	for _, p := range []string{"/services/", "/api/webhooks/", "/powerautomate/"} {
		if strings.Contains(text, p) {
			t.Errorf("%s contains a webhook path %q: %q", where, p, text)
		}
	}
}
