package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

const (
	testPort  = 41234
	ownHost   = "127.0.0.1:41234"
	ownOrigin = "http://127.0.0.1:41234"
)

const listA = header +
	"INV-1,Example Supply Co,2026-11-01,\"$1,234.50\"\n" +
	"INV-2,Sample Parts Co,2026-12-05,100\n" +
	"INV-3,Example Supply Co,2030-01-01,5\n" +
	"INV-4,Example Supply Co,2026-01-01,0\n" +
	"INV-5,Example Supply Co,not a date,5\n"

// listB has the same invoices as listA with one amount changed.
const listB = header +
	"INV-1,Example Supply Co,2026-11-01,\"$1,234.00\"\n" +
	"INV-2,Sample Parts Co,2026-12-05,100\n"

type lockedBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *lockedBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *lockedBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

type harness struct {
	t      *testing.T
	app    *App
	dir    string
	logs   *lockedBuffer
	cookie *http.Cookie
	clock  time.Time
	seen   []string // every response body, to check for leaks
}

type option func(*Config)

func newHarness(t *testing.T, dir string, opts ...option) *harness {
	t.Helper()
	h := &harness{t: t, dir: dir, logs: &lockedBuffer{}, clock: today}
	cfg := Config{
		Settings:    testSettings(t),
		Dir:         dir,
		Port:        testPort,
		Now:         func() time.Time { return h.clock },
		Log:         h.logs,
		SendTimeout: 2 * time.Second,
		ExitDelay:   time.Hour,
		IdleLimit:   15 * time.Minute,
	}
	for _, o := range opts {
		o(&cfg)
	}
	app, err := NewApp(cfg)
	if err != nil {
		t.Fatalf("NewApp: %v", err)
	}
	app.allowLoopbackHTTP = true // the test seam, so the fake on http://127.0.0.1 is allowed
	h.app = app
	h.login()
	return h
}

// login does what the browser does on the first open.
func (h *harness) login() {
	h.t.Helper()
	r := httptest.NewRequest("GET", "/?t="+h.app.token, nil)
	r.Host = ownHost
	rec := h.serve(r)
	if rec.Code != http.StatusSeeOther {
		h.t.Fatalf("login: status %d, want 303", rec.Code)
	}
	for _, c := range rec.Result().Cookies() {
		h.cookie = c
	}
	if h.cookie == nil {
		h.t.Fatal("login set no cookie")
	}
}

func (h *harness) serve(r *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.app.Handler().ServeHTTP(rec, r)
	h.seen = append(h.seen, rec.Body.String())
	return rec
}

// request builds a request the way the page's own script sends it.
func (h *harness) request(method, target, body string) *http.Request {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	r.Host = ownHost
	r.AddCookie(h.cookie)
	if method == http.MethodPost {
		r.Header.Set(tokenHeader, h.app.token)
		r.Header.Set("Origin", ownOrigin)
	}
	return r
}

func (h *harness) do(method, target, body string) *httptest.ResponseRecorder {
	return h.serve(h.request(method, target, body))
}

func decode(t *testing.T, rec *httptest.ResponseRecorder, v any) {
	t.Helper()
	if err := json.Unmarshal(rec.Body.Bytes(), v); err != nil {
		t.Fatalf("reply is not JSON (%v): %s", err, rec.Body.String())
	}
}

type fileReply struct {
	Overdue []struct {
		Invoice  string `json:"invoice"`
		Customer string `json:"customer"`
		Amount   string `json:"amount"`
		Due      string `json:"due"`
		DaysLate int    `json:"days_late"`
	} `json:"overdue"`
	Skipped []struct {
		Line   int    `json:"line"`
		Reason string `json:"reason"`
	} `json:"skipped"`
	NotDue      int    `json:"not_due"`
	Paid        int    `json:"paid"`
	Rows        int    `json:"rows"`
	Total       string `json:"total"`
	Message     string `json:"message"`
	AlreadySent bool   `json:"already_sent"`
	Error       string `json:"error"`
}

type sendReply struct {
	OK          bool   `json:"ok"`
	NeedConfirm bool   `json:"need_confirm"`
	SentAt      string `json:"sent_at"`
	Error       string `json:"error"`
}

func (h *harness) saveHook(url string) *httptest.ResponseRecorder {
	h.t.Helper()
	body, _ := json.Marshal(map[string]string{"url": url})
	return h.do("POST", "/api/webhook", string(body))
}

func (h *harness) load(csv string) fileReply {
	h.t.Helper()
	rec := h.do("POST", "/api/file", csv)
	var fr fileReply
	decode(h.t, rec, &fr)
	if rec.Code != http.StatusOK {
		h.t.Fatalf("load: status %d: %s", rec.Code, rec.Body.String())
	}
	return fr
}

func (h *harness) send(confirm bool) (int, sendReply) {
	h.t.Helper()
	body := `{"confirm":false}`
	if confirm {
		body = `{"confirm":true}`
	}
	rec := h.do("POST", "/api/send", body)
	var sr sendReply
	decode(h.t, rec, &sr)
	return rec.Code, sr
}

// --- The door: token, Host, Origin, headers ---

func TestNoTokenIsRefused(t *testing.T) {
	h := newHarness(t, t.TempDir())
	for _, target := range []string{"/", "/app.js", "/style.css", "/api/state"} {
		r := httptest.NewRequest("GET", target, nil)
		r.Host = ownHost
		if rec := h.serve(r); rec.Code != http.StatusForbidden {
			t.Errorf("GET %s without the cookie: status %d, want 403", target, rec.Code)
		}
	}
	// A POST with the header token but no cookie.
	r := httptest.NewRequest("POST", "/api/file", strings.NewReader(listA))
	r.Host = ownHost
	r.Header.Set(tokenHeader, h.app.token)
	if rec := h.serve(r); rec.Code != http.StatusForbidden {
		t.Errorf("POST without the cookie: status %d, want 403", rec.Code)
	}
	// A POST with the cookie but no header token.
	r = h.request("POST", "/api/file", listA)
	r.Header.Del(tokenHeader)
	if rec := h.serve(r); rec.Code != http.StatusForbidden {
		t.Errorf("POST without the header: status %d, want 403", rec.Code)
	}
}

func TestWrongTokenIsRefused(t *testing.T) {
	h := newHarness(t, t.TempDir())
	wrong := strings.Repeat("A", len(h.app.token))

	r := httptest.NewRequest("GET", "/?t="+wrong, nil)
	r.Host = ownHost
	rec := h.serve(r)
	if rec.Code != http.StatusForbidden {
		t.Errorf("GET /?t=wrong: status %d, want 403", rec.Code)
	}
	if len(rec.Result().Cookies()) != 0 {
		t.Error("a wrong token got a cookie")
	}

	r = httptest.NewRequest("GET", "/", nil)
	r.Host = ownHost
	r.AddCookie(&http.Cookie{Name: h.cookie.Name, Value: wrong})
	if rec := h.serve(r); rec.Code != http.StatusForbidden {
		t.Errorf("GET / with a wrong cookie: status %d, want 403", rec.Code)
	}

	r = h.request("POST", "/api/file", listA)
	r.Header.Set(tokenHeader, wrong)
	if rec := h.serve(r); rec.Code != http.StatusForbidden {
		t.Errorf("POST with a wrong header token: status %d, want 403", rec.Code)
	}
}

func TestLoginSetsAStrictCookieAndClearsTheAddressBar(t *testing.T) {
	h := newHarness(t, t.TempDir())
	r := httptest.NewRequest("GET", "/?t="+h.app.token, nil)
	r.Host = ownHost
	rec := h.serve(r)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/" {
		t.Fatalf("status %d to %q, want 303 to /", rec.Code, rec.Header().Get("Location"))
	}
	c := rec.Result().Cookies()[0]
	if !c.HttpOnly || c.SameSite != http.SameSiteStrictMode || c.Value != h.app.token {
		t.Errorf("cookie = %+v, want HttpOnly, SameSite=Strict, the token", c)
	}
	if rec := h.do("GET", "/", ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<html") {
		t.Errorf("GET / with the cookie: status %d, want the page", rec.Code)
	}
}

func TestTokensDifferEachRun(t *testing.T) {
	a := newHarness(t, t.TempDir())
	b := newHarness(t, t.TempDir())
	if a.app.token == b.app.token {
		t.Fatal("two runs made the same token")
	}
	if len(a.app.token) < 43 {
		t.Errorf("token %q is shorter than 32 bytes in base64", a.app.token)
	}
	if !regexp.MustCompile(`^[A-Za-z0-9_-]+$`).MatchString(a.app.token) {
		t.Errorf("token %q is not URL-safe", a.app.token)
	}
	// One run's cookie does not open the other.
	r := httptest.NewRequest("GET", "/", nil)
	r.Host = ownHost
	r.AddCookie(a.cookie)
	if rec := b.serve(r); rec.Code != http.StatusForbidden {
		t.Errorf("another run's cookie: status %d, want 403", rec.Code)
	}
}

func TestWrongHostIsRefused(t *testing.T) {
	h := newHarness(t, t.TempDir())
	for _, host := range []string{"evil.example:41234", "evil.example", "127.0.0.1:9999", "127.0.0.1", "localhost", "localhost:9999", "127.0.0.2:41234", "[::1]:41234", ""} {
		r := h.request("GET", "/", "")
		r.Host = host
		if rec := h.serve(r); rec.Code != http.StatusForbidden {
			t.Errorf("Host %q: status %d, want 403", host, rec.Code)
		}
		r = httptest.NewRequest("GET", "/?t="+h.app.token, nil)
		r.Host = host
		if rec := h.serve(r); rec.Code != http.StatusForbidden {
			t.Errorf("Host %q on login: status %d, want 403", host, rec.Code)
		}
		r = h.request("POST", "/api/file", listA)
		r.Host = host
		if rec := h.serve(r); rec.Code != http.StatusForbidden {
			t.Errorf("Host %q on a POST: status %d, want 403", host, rec.Code)
		}
	}
	for _, host := range []string{"127.0.0.1:41234", "localhost:41234", "LOCALHOST:41234"} {
		r := h.request("GET", "/", "")
		r.Host = host
		if rec := h.serve(r); rec.Code != http.StatusOK {
			t.Errorf("Host %q: status %d, want 200", host, rec.Code)
		}
	}
}

func TestForeignOriginIsRefused(t *testing.T) {
	h := newHarness(t, t.TempDir())
	for _, origin := range []string{"http://evil.example", "https://127.0.0.1:41234", "http://127.0.0.1:9999", "http://localhost:9999", "null"} {
		r := h.request("POST", "/api/file", listA)
		r.Header.Set("Origin", origin)
		if rec := h.serve(r); rec.Code != http.StatusForbidden {
			t.Errorf("Origin %q: status %d, want 403", origin, rec.Code)
		}
	}
	for _, origin := range []string{ownOrigin, "http://localhost:41234", ""} {
		r := h.request("POST", "/api/file", listA)
		if origin == "" {
			r.Header.Del("Origin")
		} else {
			r.Header.Set("Origin", origin)
		}
		if rec := h.serve(r); rec.Code != http.StatusOK {
			t.Errorf("Origin %q: status %d, want 200", origin, rec.Code)
		}
	}
	// A cross-site fetch says so in Sec-Fetch-Site even when Origin is missing.
	r := h.request("POST", "/api/file", listA)
	r.Header.Del("Origin")
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	if rec := h.serve(r); rec.Code != http.StatusForbidden {
		t.Errorf("Sec-Fetch-Site cross-site: status %d, want 403", rec.Code)
	}
}

func TestSecurityHeaders(t *testing.T) {
	h := newHarness(t, t.TempDir())
	page := h.do("GET", "/", "")
	bare := httptest.NewRequest("GET", "/", nil)
	bare.Host = ownHost
	refused := h.serve(bare)
	for name, rec := range map[string]*httptest.ResponseRecorder{"page": page, "refusal": refused} {
		hd := rec.Header()
		csp := hd.Get("Content-Security-Policy")
		for _, want := range []string{"default-src 'self'", "frame-ancestors 'none'", "script-src 'self'"} {
			if !strings.Contains(csp, want) {
				t.Errorf("%s: CSP %q lacks %q", name, csp, want)
			}
		}
		if strings.Contains(csp, "unsafe-inline") || strings.Contains(csp, "unsafe-eval") || strings.Contains(csp, "*") {
			t.Errorf("%s: CSP %q is not strict", name, csp)
		}
		for k, v := range map[string]string{
			"X-Content-Type-Options": "nosniff",
			"Referrer-Policy":        "no-referrer",
			"Cache-Control":          "no-store",
		} {
			if hd.Get(k) != v {
				t.Errorf("%s: %s = %q, want %q", name, k, hd.Get(k), v)
			}
		}
	}
}

func TestPageLoadsNothingFromElsewhere(t *testing.T) {
	h := newHarness(t, t.TempDir())
	page := h.do("GET", "/", "").Body.String()
	scriptTag := regexp.MustCompile(`<script[^>]*>`)
	tags := scriptTag.FindAllString(page, -1)
	if len(tags) == 0 {
		t.Fatal("the page has no script tag")
	}
	for _, tag := range tags {
		if !strings.Contains(tag, `src="/`) {
			t.Errorf("inline or outside script: %s", tag)
		}
	}
	if regexp.MustCompile(`\son[a-z]+=`).MatchString(page) {
		t.Error("the page has an inline event handler")
	}
	for _, target := range []string{"/", "/app.js", "/style.css"} {
		rec := h.do("GET", target, "")
		if rec.Code != http.StatusOK {
			t.Errorf("GET %s: status %d", target, rec.Code)
		}
		if regexp.MustCompile(`(?i)(https?:)?//[a-z0-9]`).MatchString(rec.Body.String()) {
			t.Errorf("%s names another site", target)
		}
	}
}

// --- What the page does ---

func TestPageSaysWhichDatesItReads(t *testing.T) {
	h := newHarness(t, t.TempDir())
	page := h.do("GET", "/", "").Body.String()
	for _, want := range []string{"2026-11-30", "11/30/2026", "03/04/2026", "month first", "March 4, 2026"} {
		if !strings.Contains(page, want) {
			t.Errorf("the page does not say %q", want)
		}
	}
}

func TestFileReplyListsTwoWayDates(t *testing.T) {
	h := newHarness(t, t.TempDir())
	rec := h.do("POST", "/api/file", header+
		"T-1,Example Supply Co,03/04/2026,10.00\n"+
		"T-2,Example Supply Co,2026-03-04,10.00\n")
	var got struct {
		TwoWay []struct {
			Line int    `json:"line"`
			Text string `json:"text"`
			Read string `json:"read"`
		} `json:"two_way_dates"`
	}
	decode(t, rec, &got)
	if len(got.TwoWay) != 1 {
		t.Fatalf("two_way_dates = %+v, want one: %s", got.TwoWay, rec.Body.String())
	}
	if d := got.TwoWay[0]; d.Line != 2 || d.Text != "03/04/2026" || d.Read != "March 4, 2026" {
		t.Errorf("two-way date = %+v, want line 2, 03/04/2026, read as March 4, 2026", d)
	}

	// A file with none sends an empty list, not null, so the page needs no
	// special case.
	rec = h.do("POST", "/api/file", header+"T-3,Example Supply Co,2026-03-04,10.00\n")
	if !strings.Contains(rec.Body.String(), `"two_way_dates":[]`) {
		t.Errorf("reply = %s, want an empty two_way_dates list", rec.Body.String())
	}
}

func TestNothingIsSentBeforeSendIsPressed(t *testing.T) {
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok") })
	h := newHarness(t, t.TempDir())

	if rec := h.saveHook(f.srv.URL + slackPath); rec.Code != http.StatusOK {
		t.Fatalf("save: status %d: %s", rec.Code, rec.Body.String())
	}
	h.do("GET", "/", "")
	h.do("GET", "/app.js", "")
	h.do("GET", "/api/state", "")
	fr := h.load(listA)
	h.do("GET", "/api/state", "")
	fr = h.load(listA)
	if f.count() != 0 {
		t.Fatalf("the fake got %d requests before Send was pressed", f.count())
	}

	// What the page shows.
	if len(fr.Overdue) != 2 || fr.Overdue[0].Invoice != "INV-1" || fr.Overdue[0].Amount != "$1,234.50" || fr.Overdue[0].DaysLate != 35 {
		t.Errorf("overdue = %+v", fr.Overdue)
	}
	if len(fr.Skipped) != 1 || fr.Skipped[0].Line != 6 || fr.Skipped[0].Reason == "" {
		t.Errorf("skipped = %+v, want line 6 with a reason", fr.Skipped)
	}
	if fr.NotDue != 1 || fr.Paid != 1 || fr.Rows != 5 || fr.Total != "$1,334.50" {
		t.Errorf("counts = %+v", fr)
	}
	if fr.Message != BuildMessage(testSettings(t), pick(t, listA), today) {
		t.Errorf("shown message = %q", fr.Message)
	}

	code, sr := h.send(false)
	if code != http.StatusOK || !sr.OK {
		t.Fatalf("send: %d %+v", code, sr)
	}
	if f.count() != 1 {
		t.Fatalf("the fake got %d requests after one Send, want 1", f.count())
	}
	var got map[string]any // Slack's body also carries mrkdwn: false
	if err := json.Unmarshal(f.last(t), &got); err != nil {
		t.Fatal(err)
	}
	if got["text"] != fr.Message {
		t.Errorf("sent %q, but the page showed %q", got["text"], fr.Message)
	}
}

func TestTestMessageSendsOnlyWhenPressed(t *testing.T) {
	f := newFake(t, status(http.StatusNoContent))
	h := newHarness(t, t.TempDir())
	h.saveHook(f.srv.URL + discordPath)
	if f.count() != 0 {
		t.Fatal("saving the address sent something")
	}
	rec := h.do("POST", "/api/test", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("test: status %d: %s", rec.Code, rec.Body.String())
	}
	if f.count() != 1 {
		t.Fatalf("the fake got %d requests, want 1", f.count())
	}
	if !strings.Contains(strings.ToLower(string(f.last(t))), "test message") {
		t.Errorf("test body = %s", f.last(t))
	}
}

func TestSecondSendOfTheSameList(t *testing.T) {
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok") })
	dir := t.TempDir()
	h := newHarness(t, dir)
	h.saveHook(f.srv.URL + slackPath)
	h.load(listA)
	if code, sr := h.send(false); code != http.StatusOK || !sr.OK {
		t.Fatalf("first send: %d %+v", code, sr)
	}

	// The same list again, without the confirm.
	if fr := h.load(listA); !fr.AlreadySent {
		t.Error("loading a sent list did not say it was already sent")
	}
	code, sr := h.send(false)
	if code != http.StatusConflict || !sr.NeedConfirm || sr.SentAt == "" || sr.OK {
		t.Errorf("second send: %d %+v, want 409 asking to confirm", code, sr)
	}
	if f.count() != 1 {
		t.Fatalf("the second send went without a confirm (%d requests)", f.count())
	}

	// With the confirm it goes.
	if code, sr := h.send(true); code != http.StatusOK || !sr.OK {
		t.Fatalf("confirmed send: %d %+v", code, sr)
	}
	if f.count() != 2 {
		t.Fatalf("the confirmed send did not go (%d requests)", f.count())
	}

	// A different list goes without a confirm.
	if fr := h.load(listB); fr.AlreadySent {
		t.Error("a different list was marked as already sent")
	}
	if code, sr := h.send(false); code != http.StatusOK || !sr.OK {
		t.Fatalf("different list: %d %+v", code, sr)
	}
	if f.count() != 3 {
		t.Fatalf("the different list did not go (%d requests)", f.count())
	}

	// A new run reads the same run log and still asks.
	h2 := newHarness(t, dir)
	h2.load(listA)
	if code, _ := h2.send(false); code != http.StatusConflict {
		t.Errorf("a new run sent the same list again without asking: %d", code)
	}
	if f.count() != 3 {
		t.Errorf("the fake got %d requests, want 3", f.count())
	}
}

func TestFailedSendDoesNotBlockTheNextTry(t *testing.T) {
	fail := true
	var mu sync.Mutex
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if fail {
			w.WriteHeader(http.StatusInternalServerError)
		}
	})
	h := newHarness(t, t.TempDir())
	h.saveHook(f.srv.URL + slackPath)
	h.load(listA)
	if code, sr := h.send(false); code != http.StatusBadGateway || sr.OK || sr.Error == "" {
		t.Errorf("failed send: %d %+v, want 502 with an error", code, sr)
	}
	mu.Lock()
	fail = false
	mu.Unlock()
	if code, sr := h.send(false); code != http.StatusOK || !sr.OK {
		t.Errorf("retry after a failure: %d %+v, want it to go without a confirm", code, sr)
	}
}

func TestSendNeedsAFileAndAnAddress(t *testing.T) {
	f := newFake(t, nil)
	h := newHarness(t, t.TempDir())
	if code, _ := h.send(false); code != http.StatusBadRequest {
		t.Errorf("send with nothing: %d, want 400", code)
	}
	h.load(listA)
	if code, _ := h.send(false); code != http.StatusBadRequest {
		t.Errorf("send with no address: %d, want 400", code)
	}
	h.saveHook(f.srv.URL + slackPath)
	h.load(header)
	if code, _ := h.send(false); code != http.StatusBadRequest {
		t.Errorf("send with no overdue invoices: %d, want 400", code)
	}
	if f.count() != 0 {
		t.Errorf("the fake got %d requests", f.count())
	}
}

func TestBadFileIsReportedPlainly(t *testing.T) {
	h := newHarness(t, t.TempDir())
	for _, csv := range []string{"", "Name,Total\nA,1\n"} {
		rec := h.do("POST", "/api/file", csv)
		var fr fileReply
		decode(t, rec, &fr)
		if rec.Code != http.StatusBadRequest || fr.Error == "" {
			t.Errorf("file %q: %d %+v, want 400 with a reason", csv, rec.Code, fr)
		}
	}
}

func TestFileSizeCap(t *testing.T) {
	h := newHarness(t, t.TempDir())
	big := header + strings.Repeat("INV-9,Example Supply Co,2026-01-01,1.00\n", maxUpload/40+10)
	rec := h.do("POST", "/api/file", big)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("a file over the cap: status %d, want 413", rec.Code)
	}
}

func TestPageCannotUseTheLoopbackSeam(t *testing.T) {
	f := newFake(t, nil)
	h := newHarness(t, t.TempDir())
	h.app.allowLoopbackHTTP = false
	rec := h.saveHook(f.srv.URL + slackPath)
	if rec.Code != http.StatusBadRequest {
		t.Errorf("save a loopback http address without the seam: status %d, want 400", rec.Code)
	}
	if _, err := os.Stat(filepath.Join(h.dir, webhookFile)); !os.IsNotExist(err) {
		t.Error("the refused address was saved")
	}
}

func TestWebhookNeverLeaks(t *testing.T) {
	f := newFake(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		io.WriteString(w, "bad hook "+r.URL.String())
	})
	h := newHarness(t, t.TempDir())
	hookURL := f.srv.URL + slackPath

	rec := h.saveHook(hookURL)
	var saved struct {
		Label string `json:"label"`
	}
	decode(t, rec, &saved)
	if saved.Label != "Slack webhook ending in …XYZ1" {
		t.Errorf("label = %q, want the masked form", saved.Label)
	}
	state := h.do("GET", "/api/state", "")
	if !strings.Contains(state.Body.String(), "Slack webhook ending in …XYZ1") {
		t.Errorf("state does not show the masked address: %s", state.Body.String())
	}

	// A test message and a send to a service that fails.
	h.load(listA)
	if rec := h.do("POST", "/api/test", ""); rec.Code != http.StatusBadGateway {
		t.Errorf("test to a failing service: status %d, want 502", rec.Code)
	}
	if code, _ := h.send(false); code != http.StatusBadGateway {
		t.Errorf("send to a failing service: status %d, want 502", code)
	}
	// A send to a service that is not there.
	f.srv.Close()
	if code, _ := h.send(false); code != http.StatusBadGateway {
		t.Errorf("send to a closed service: status %d, want 502", code)
	}
	h.do("GET", "/", "")

	for i, body := range h.seen {
		assertNoSecret(t, "reply "+strconv.Itoa(i), body, f.srv.URL)
	}
	logs := h.logs.String()
	if logs == "" {
		t.Error("nothing was logged, so this test proves nothing about logs")
	}
	assertNoSecret(t, "console log", logs, f.srv.URL)
	if !strings.Contains(logs, "…XYZ1") {
		t.Errorf("the log does not name the address in its masked form:\n%s", logs)
	}
	raw, err := os.ReadFile(filepath.Join(h.dir, runLogFile))
	if err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(string(raw), "\n"); n != 3 {
		t.Errorf("run log has %d lines, want 3 (one test, two sends):\n%s", n, raw)
	}
	assertNoSecret(t, "run log", string(raw), f.srv.URL)
	// The saved file is the one place the address lives.
	saveRaw, err := os.ReadFile(filepath.Join(h.dir, webhookFile))
	if err != nil || !strings.Contains(string(saveRaw), "SecretPartXYZ1") {
		t.Errorf("the saved file does not hold the address: %v", err)
	}
}

func TestForgetAddress(t *testing.T) {
	f := newFake(t, nil)
	h := newHarness(t, t.TempDir())
	h.saveHook(f.srv.URL + slackPath)
	if rec := h.do("POST", "/api/webhook/forget", ""); rec.Code != http.StatusOK {
		t.Fatalf("forget: status %d", rec.Code)
	}
	if strings.Contains(h.do("GET", "/api/state", "").Body.String(), "XYZ1") {
		t.Error("state still shows the address after forget")
	}
}

// --- When it stops ---

func TestStopsAfterASuccessfulSend(t *testing.T) {
	f := newFake(t, nil)
	h := newHarness(t, t.TempDir(), func(c *Config) { c.ExitDelay = 20 * time.Millisecond })
	h.saveHook(f.srv.URL + slackPath)
	h.load(listA)
	select {
	case <-h.app.Done():
		t.Fatal("stopped before the send")
	default:
	}
	if code, _ := h.send(false); code != http.StatusOK {
		t.Fatalf("send: %d", code)
	}
	select {
	case <-h.app.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("did not stop after a successful send")
	}
}

func TestQuitButton(t *testing.T) {
	h := newHarness(t, t.TempDir())
	if rec := h.do("POST", "/api/quit", ""); rec.Code != http.StatusOK {
		t.Fatalf("quit: status %d", rec.Code)
	}
	select {
	case <-h.app.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("did not stop after Quit")
	}
}

func TestStopsAfterAQuietSpell(t *testing.T) {
	h := newHarness(t, t.TempDir())
	h.do("GET", "/api/state", "")
	h.clock = h.clock.Add(14 * time.Minute)
	h.app.checkIdle()
	select {
	case <-h.app.Done():
		t.Fatal("stopped after 14 quiet minutes")
	default:
	}
	// A refused request does not keep it awake.
	bare := httptest.NewRequest("GET", "/api/state", nil)
	bare.Host = ownHost
	h.serve(bare)
	h.clock = h.clock.Add(2 * time.Minute)
	h.app.checkIdle()
	select {
	case <-h.app.Done():
	case <-time.After(time.Second):
		t.Fatal("did not stop after 16 quiet minutes")
	}
}

func TestRequestsKeepItAwake(t *testing.T) {
	h := newHarness(t, t.TempDir())
	for i := 0; i < 3; i++ {
		h.clock = h.clock.Add(10 * time.Minute)
		h.do("GET", "/api/state", "")
		h.app.checkIdle()
	}
	select {
	case <-h.app.Done():
		t.Fatal("stopped while in use")
	default:
	}
}
