package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

const startAddr = "http://127.0.0.1:5000/?t=abc"

// shown records what offerAddress put in front of the person.
type shown struct {
	mu    sync.Mutex
	texts []string
	got   chan struct{}
}

func newShown() *shown { return &shown{got: make(chan struct{}, 4)} }

func (s *shown) show(text string) {
	s.mu.Lock()
	s.texts = append(s.texts, text)
	s.mu.Unlock()
	s.got <- struct{}{}
}

func (s *shown) all() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.texts...)
}

func TestAddressIsShownWhenTheBrowserCannotOpen(t *testing.T) {
	s := newShown()
	opened := make(chan struct{})
	open := func(string) error { return errors.New("no browser") }
	go offerAddress(startAddr, open, opened, time.Hour, s.show)

	select {
	case <-s.got:
	case <-time.After(5 * time.Second):
		t.Fatal("nothing was shown, though the browser could not open")
	}
	if got := s.all(); len(got) != 1 || !strings.Contains(got[0], startAddr) {
		t.Errorf("shown = %q, want one message with the whole address", got)
	}
}

func TestAddressIsShownWhenThePageIsNeverOpened(t *testing.T) {
	// The browser started, but the page never asked for the token. The
	// person still needs the address.
	s := newShown()
	opened := make(chan struct{})
	var asked string
	open := func(addr string) error { asked = addr; return nil }
	go offerAddress(startAddr, open, opened, 20*time.Millisecond, s.show)

	select {
	case <-s.got:
	case <-time.After(5 * time.Second):
		t.Fatal("nothing was shown, though the page was never opened")
	}
	if asked != startAddr {
		t.Errorf("browser asked to open %q, want %q", asked, startAddr)
	}
	if got := s.all(); len(got) != 1 || !strings.Contains(got[0], startAddr) {
		t.Errorf("shown = %q, want one message with the whole address", got)
	}
}

func TestNothingIsShownWhenThePageOpens(t *testing.T) {
	s := newShown()
	opened := make(chan struct{})
	open := func(string) error { close(opened); return nil }
	done := make(chan struct{})
	go func() { offerAddress(startAddr, open, opened, 50*time.Millisecond, s.show); close(done) }()

	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("offerAddress did not return after the page opened")
	}
	if got := s.all(); len(got) != 0 {
		t.Errorf("shown = %q, want nothing", got)
	}
}

func TestNoBrowserTextSaysWhatToDo(t *testing.T) {
	copied := noBrowserText(startAddr, true)
	typed := noBrowserText(startAddr, false)
	for _, text := range []string{copied, typed} {
		for _, want := range []string{startAddr, "Quit the program"} {
			if !strings.Contains(text, want) {
				t.Errorf("text does not say %q:\n%s", want, text)
			}
		}
		if strings.ContainsAny(text, ";—") {
			t.Errorf("text has a semicolon or an em dash:\n%s", text)
		}
	}
	if !strings.Contains(copied, "Ctrl+V") {
		t.Errorf("when the address is copied, the text does not say to paste it:\n%s", copied)
	}
	// The box never claims a copy that did not happen.
	if strings.Contains(typed, "copied") || strings.Contains(typed, "Ctrl+V") {
		t.Errorf("when the copy failed, the text still talks about pasting:\n%s", typed)
	}
}

// Opened closes on the first visit with the right token, and not before.
func TestOpenedClosesOnTheTokenVisit(t *testing.T) {
	app, err := NewApp(Config{Settings: testSettings(t), Dir: t.TempDir(), Port: testPort, IdleLimit: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	visit := func(target string) {
		r := httptest.NewRequest(http.MethodGet, target, nil)
		r.Host = ownHost
		app.Handler().ServeHTTP(httptest.NewRecorder(), r)
	}
	isOpen := func() bool {
		select {
		case <-app.Opened():
			return true
		default:
			return false
		}
	}

	visit("/")
	visit("/?t=wrong")
	if isOpen() {
		t.Fatal("Opened closed without the right token")
	}
	visit("/?t=" + app.token)
	if !isOpen() {
		t.Fatal("Opened did not close after the token visit")
	}
	visit("/?t=" + app.token) // a second visit must not panic on a closed channel
}
