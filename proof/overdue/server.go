package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

const (
	// tokenHeader carries the run's token on every POST. Only the page's own
	// script can send it: a form on another site cannot set a header, and a
	// script on another site cannot read the page to learn the token.
	tokenHeader           = "X-Overdue-Token"
	maxUpload             = 5 << 20 // 5 MB
	contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; " +
		"connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
)

// Config is what main, or a test, hands to NewApp.
type Config struct {
	Settings    Settings
	Dir         string // the config folder for the address and the run log
	Port        int    // the port the server listens on, for the Host and Origin checks
	Now         func() time.Time
	Log         io.Writer // the console. Never given the address.
	SendTimeout time.Duration
	ExitDelay   time.Duration // how long after a good send the program stops
	IdleLimit   time.Duration // how long with no requests before it stops
}

// App is the local page and what it can do.
type App struct {
	settings  Settings
	store     Store
	sender    *Sender
	now       func() time.Time
	log       *log.Logger
	token     string
	port      string
	cookie    string
	exitDelay time.Duration
	idleLimit time.Duration
	page      *template.Template
	mux       *http.ServeMux

	// allowLoopbackHTTP is the test seam for ParseWebhook. Only tests set it.
	allowLoopbackHTTP bool

	mu       sync.Mutex
	lastSeen time.Time
	list     *shownList // what the page last showed

	sendMu sync.Mutex // one send at a time, so a double click cannot send twice

	done     chan struct{}
	doneOnce sync.Once

	opened     chan struct{} // closes when the browser first opens the page
	openedOnce sync.Once
}

// shownList is the list and message the page showed. Send sends exactly this.
type shownList struct {
	pick        Pick
	message     string
	fingerprint string
}

func NewApp(c Config) (*App, error) {
	if c.Now == nil {
		c.Now = time.Now
	}
	if c.Log == nil {
		c.Log = io.Discard
	}
	page, err := template.ParseFS(webFS, "web/index.html")
	if err != nil {
		return nil, err
	}
	a := &App{
		settings:  c.Settings,
		store:     Store{Dir: c.Dir},
		sender:    NewSender(c.SendTimeout),
		now:       c.Now,
		log:       log.New(c.Log, "", log.Ltime),
		token:     newToken(),
		port:      strconv.Itoa(c.Port),
		cookie:    "overdue_" + strconv.Itoa(c.Port),
		exitDelay: c.ExitDelay,
		idleLimit: c.IdleLimit,
		page:      page,
		done:      make(chan struct{}),
		opened:    make(chan struct{}),
	}
	a.lastSeen = a.now()

	m := http.NewServeMux()
	m.HandleFunc("GET /{$}", a.servePage)
	m.HandleFunc("GET /app.js", a.serveStatic("web/app.js", "text/javascript; charset=utf-8"))
	m.HandleFunc("GET /style.css", a.serveStatic("web/style.css", "text/css; charset=utf-8"))
	m.HandleFunc("GET /api/state", a.handleState)
	m.HandleFunc("POST /api/webhook", a.handleSaveWebhook)
	m.HandleFunc("POST /api/webhook/forget", a.handleForgetWebhook)
	m.HandleFunc("POST /api/file", a.handleFile)
	m.HandleFunc("POST /api/test", a.handleTest)
	m.HandleFunc("POST /api/send", a.handleSend)
	m.HandleFunc("POST /api/quit", a.handleQuit)
	a.mux = m
	return a, nil
}

// newToken makes 32 random bytes, written URL-safe.
func newToken() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic("no random source: " + err.Error())
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

// Done closes when the program should stop.
func (a *App) Done() <-chan struct{} { return a.done }

func (a *App) stop() { a.doneOnce.Do(func() { close(a.done) }) }

// Opened closes when the browser first opens the page with the token.
func (a *App) Opened() <-chan struct{} { return a.opened }

// checkIdle stops the program after a quiet spell. main calls it on a timer.
func (a *App) checkIdle() {
	a.mu.Lock()
	quiet := a.now().Sub(a.lastSeen)
	a.mu.Unlock()
	if quiet >= a.idleLimit {
		a.log.Printf("No one used the page for %d minutes, so the program is stopping.", int(quiet.Minutes()))
		a.stop()
	}
}

func (a *App) touch() {
	a.mu.Lock()
	a.lastSeen = a.now()
	a.mu.Unlock()
}

// Handler is the whole door. Every request passes these checks in order:
//  1. The Host header names this server, so a DNS rebinding page is refused.
//  2. The first GET carries ?t=TOKEN. It gets an HttpOnly, SameSite=Strict
//     cookie and a redirect to /, so the token leaves the address bar.
//  3. Every other request needs that cookie.
//  4. Every POST also needs the token in a header, and an Origin (if sent)
//     that is this server.
func (a *App) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentSecurityPolicy)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Frame-Options", "DENY")

		if !a.hostOK(r.Host) {
			refuse(w)
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/" && r.URL.Query().Has("t") {
			if !a.tokenOK(r.URL.Query().Get("t")) {
				refuse(w)
				return
			}
			http.SetCookie(w, &http.Cookie{
				Name:     a.cookie,
				Value:    a.token,
				Path:     "/",
				HttpOnly: true,
				SameSite: http.SameSiteStrictMode,
			})
			a.touch()
			a.openedOnce.Do(func() { close(a.opened) })
			http.Redirect(w, r, "/", http.StatusSeeOther)
			return
		}
		if c, err := r.Cookie(a.cookie); err != nil || !a.tokenOK(c.Value) {
			refuse(w)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if !a.tokenOK(r.Header.Get(tokenHeader)) {
				refuse(w)
				return
			}
			if o := r.Header.Get("Origin"); o != "" && !a.originOK(o) {
				refuse(w)
				return
			}
			if s := r.Header.Get("Sec-Fetch-Site"); s != "" && s != "same-origin" {
				refuse(w)
				return
			}
		}
		a.touch()
		a.mux.ServeHTTP(w, r)
	})
}

func (a *App) hostOK(host string) bool {
	return strings.EqualFold(host, "127.0.0.1:"+a.port) || strings.EqualFold(host, "localhost:"+a.port)
}

func (a *App) originOK(origin string) bool {
	return origin == "http://127.0.0.1:"+a.port || strings.EqualFold(origin, "http://localhost:"+a.port)
}

func (a *App) tokenOK(s string) bool {
	return subtle.ConstantTimeCompare([]byte(s), []byte(a.token)) == 1
}

func refuse(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusForbidden)
	io.WriteString(w, "This page only opens from the program itself. Close this tab and open the program again.\n")
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func (a *App) servePage(w http.ResponseWriter, r *http.Request) {
	c := a.settings.Columns
	var buf bytes.Buffer
	err := a.page.Execute(&buf, map[string]any{
		"Token":    a.token,
		"Name":     a.settings.Name,
		"Columns":  []string{c.Invoice, c.Customer, c.DueDate, c.AmountDue},
		"DaysLate": a.settings.DaysLate,
		"MaxMB":    maxUpload >> 20,
	})
	if err != nil {
		http.Error(w, "The page could not be built.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Write(buf.Bytes())
}

func (a *App) serveStatic(name, ctype string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		data, err := webFS.ReadFile(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", ctype)
		w.Write(data)
	}
}

func (a *App) handleState(w http.ResponseWriter, r *http.Request) {
	reply := map[string]any{"webhook": ""}
	hook, ok, err := a.store.LoadWebhook(a.allowLoopbackHTTP)
	if err != nil {
		reply["webhook_error"] = err.Error()
	} else if ok {
		reply["webhook"] = hook.Masked()
	}
	writeJSON(w, http.StatusOK, reply)
}

func (a *App) handleSaveWebhook(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&in); err != nil {
		fail(w, http.StatusBadRequest, "The address could not be read. Paste it again.")
		return
	}
	hook, err := ParseWebhook(in.URL, a.allowLoopbackHTTP)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := a.store.SaveWebhook(hook); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	a.log.Printf("Saved the chat address: %s.", hook.Masked())
	writeJSON(w, http.StatusOK, map[string]string{"label": hook.Masked()})
}

func (a *App) handleForgetWebhook(w http.ResponseWriter, r *http.Request) {
	if err := a.store.ForgetWebhook(); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	a.log.Printf("Deleted the saved chat address.")
	writeJSON(w, http.StatusOK, map[string]string{})
}

func (a *App) handleFile(w http.ResponseWriter, r *http.Request) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxUpload))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			fail(w, http.StatusRequestEntityTooLarge, fmt.Sprintf("That file is bigger than %d MB. Pick an export with fewer rows.", maxUpload>>20))
			return
		}
		fail(w, http.StatusBadRequest, "The file could not be read. Pick it again.")
		return
	}
	now := a.now()
	p, err := PickOverdue(bytes.NewReader(data), a.settings, now)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	shown := &shownList{pick: p}
	if len(p.Overdue) > 0 {
		shown.message = BuildMessage(a.settings, p, now)
		shown.fingerprint = Fingerprint(p.Overdue)
	}
	a.mu.Lock()
	a.list = shown
	a.mu.Unlock()

	type row struct {
		Invoice  string `json:"invoice"`
		Customer string `json:"customer"`
		Amount   string `json:"amount"`
		Due      string `json:"due"`
		DaysLate int    `json:"days_late"`
	}
	type skipped struct {
		Line   int    `json:"line"`
		Reason string `json:"reason"`
	}
	type twoWay struct {
		Line int    `json:"line"`
		Text string `json:"text"`
		Read string `json:"read"`
	}
	reply := struct {
		Overdue     []row     `json:"overdue"`
		Skipped     []skipped `json:"skipped"`
		TwoWay      []twoWay  `json:"two_way_dates"`
		NotDue      int       `json:"not_due"`
		Paid        int       `json:"paid"`
		Rows        int       `json:"rows"`
		Total       string    `json:"total"`
		Message     string    `json:"message"`
		AlreadySent bool      `json:"already_sent"`
		SentAt      string    `json:"sent_at"`
	}{
		Overdue: []row{}, Skipped: []skipped{}, TwoWay: []twoWay{},
		NotDue: p.NotDue, Paid: p.Paid, Rows: p.Rows,
		Total:   formatMoney(p.TotalCents(), a.settings.Currency),
		Message: shown.message,
	}
	for _, inv := range p.Overdue {
		reply.Overdue = append(reply.Overdue, row{inv.Number, inv.Customer,
			formatMoney(inv.AmountCents, a.settings.Currency), inv.Due.Format("Jan 2, 2006"), inv.DaysLate})
	}
	for _, s := range p.Skipped {
		reply.Skipped = append(reply.Skipped, skipped{s.Line, s.Reason})
	}
	for _, d := range p.TwoWay {
		reply.TwoWay = append(reply.TwoWay, twoWay{d.Line, d.Text, d.Read.Format("January 2, 2006")})
	}
	if shown.fingerprint != "" {
		if at, sent, err := a.store.LastSent(shown.fingerprint); err == nil && sent {
			reply.AlreadySent, reply.SentAt = true, sentWhen(at)
		}
	}
	a.log.Printf("Read a file: %d rows, %d past due, %d skipped. Nothing was sent.", p.Rows, len(p.Overdue), len(p.Skipped))
	writeJSON(w, http.StatusOK, reply)
}

func sentWhen(t time.Time) string {
	return t.Local().Format("January 2, 2006 at 3:04 PM")
}

func (a *App) handleTest(w http.ResponseWriter, r *http.Request) {
	hook, ok, err := a.store.LoadWebhook(a.allowLoopbackHTTP)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if !ok {
		fail(w, http.StatusBadRequest, "Save a chat address first.")
		return
	}
	text := fmt.Sprintf("Test message from %s. If you can read this, the chat address works.", a.settings.Name)
	err = a.sender.Send(r.Context(), hook, text)
	a.record("test", 0, "", err)
	if err != nil {
		a.log.Printf("The test message to the %s did not go: %v", hook.Masked(), err)
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	a.log.Printf("Sent a test message to the %s.", hook.Masked())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *App) handleSend(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Confirm bool `json:"confirm"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<10)).Decode(&in); err != nil && err != io.EOF {
		fail(w, http.StatusBadRequest, "The request could not be read.")
		return
	}

	a.sendMu.Lock()
	defer a.sendMu.Unlock()

	a.mu.Lock()
	list := a.list
	a.mu.Unlock()
	if list == nil {
		fail(w, http.StatusBadRequest, "Pick your invoice file first.")
		return
	}
	if len(list.pick.Overdue) == 0 {
		fail(w, http.StatusBadRequest, "No invoices are past due, so there is nothing to send.")
		return
	}
	hook, ok, err := a.store.LoadWebhook(a.allowLoopbackHTTP)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if !ok {
		fail(w, http.StatusBadRequest, "Save a chat address first.")
		return
	}
	if !in.Confirm {
		at, sent, err := a.store.LastSent(list.fingerprint)
		if err != nil {
			fail(w, http.StatusInternalServerError, "Could not read the run log, so the program cannot tell if this list was sent before. Nothing was sent.")
			return
		}
		if sent {
			writeJSON(w, http.StatusConflict, map[string]any{"need_confirm": true, "sent_at": sentWhen(at)})
			return
		}
	}

	n := len(list.pick.Overdue)
	err = a.sender.Send(r.Context(), hook, list.message)
	a.record("list", n, list.fingerprint, err)
	if err != nil {
		a.log.Printf("The list of %d invoices to the %s did not go: %v", n, hook.Masked(), err)
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	a.log.Printf("Sent the list of %d invoices to the %s. The program will stop in a moment.", n, hook.Masked())
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true, "closing": true})
	time.AfterFunc(a.exitDelay, a.stop)
}

// record writes one line to the run log. A failure to write is said on the
// console, and the send result stands.
func (a *App) record(what string, n int, fingerprint string, sendErr error) {
	e := RunEntry{Time: a.now(), What: what, Invoices: n, Fingerprint: fingerprint, OK: sendErr == nil}
	if sendErr != nil {
		e.Note = sendErr.Error()
	}
	if e.Fingerprint == "" {
		e.Fingerprint = "none"
	}
	if err := a.store.AppendRun(e); err != nil {
		a.log.Printf("Could not write to the run log.")
	}
}

func (a *App) handleQuit(w http.ResponseWriter, r *http.Request) {
	a.log.Printf("Quit was pressed, so the program is stopping.")
	writeJSON(w, http.StatusOK, map[string]string{})
	a.stop()
}
