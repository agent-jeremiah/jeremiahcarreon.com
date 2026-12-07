package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestSaveWebhookIsPrivate(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "overdue-invoices")
	st := Store{Dir: dir}
	hook := Webhook{Kind: KindSlack, URL: "https://hooks.slack.com" + slackPath}
	if err := st.SaveWebhook(hook); err != nil {
		t.Fatalf("SaveWebhook: %v", err)
	}
	got, ok, err := st.LoadWebhook(false)
	if err != nil || !ok || got != hook {
		t.Fatalf("LoadWebhook = %+v, %v, %v, want %+v", got, ok, err, hook)
	}
	if runtime.GOOS == "windows" {
		t.Skip("file modes do not apply on Windows")
	}
	fi, err := os.Stat(dir)
	if err != nil {
		t.Fatal(err)
	}
	if mode := fi.Mode().Perm(); mode != 0o700 {
		t.Errorf("folder mode = %o, want 700", mode)
	}
	fi, err = os.Stat(filepath.Join(dir, webhookFile))
	if err != nil {
		t.Fatal(err)
	}
	if mode := fi.Mode().Perm(); mode != 0o600 {
		t.Errorf("file mode = %o, want 600", mode)
	}
}

func TestSaveWebhookTightensAnOpenFolderAndFile(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("file modes do not apply on Windows")
	}
	dir := filepath.Join(t.TempDir(), "overdue-invoices")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, webhookFile), []byte("{}"), 0o644); err != nil {
		t.Fatal(err)
	}
	st := Store{Dir: dir}
	if err := st.SaveWebhook(Webhook{Kind: KindSlack, URL: "https://hooks.slack.com" + slackPath}); err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]os.FileMode{dir: 0o700, filepath.Join(dir, webhookFile): 0o600} {
		fi, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		if fi.Mode().Perm() != want {
			t.Errorf("%s mode = %o, want %o", filepath.Base(path), fi.Mode().Perm(), want)
		}
	}
}

func TestLoadWebhookChecksTheSavedAddress(t *testing.T) {
	dir := t.TempDir()
	st := Store{Dir: dir}
	if _, ok, err := st.LoadWebhook(false); ok || err != nil {
		t.Errorf("nothing saved: ok = %v, err = %v", ok, err)
	}
	// A saved address that is not allowed (someone edited the file) is not used.
	if err := os.WriteFile(filepath.Join(dir, webhookFile), []byte(`{"url":"https://evil.example/x"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, ok, _ := st.LoadWebhook(false); ok {
		t.Error("an address that fails the check was loaded")
	}
}

func TestForgetWebhook(t *testing.T) {
	st := Store{Dir: t.TempDir()}
	if err := st.SaveWebhook(Webhook{Kind: KindDiscord, URL: "https://discord.com" + discordPath}); err != nil {
		t.Fatal(err)
	}
	if err := st.ForgetWebhook(); err != nil {
		t.Fatal(err)
	}
	if _, ok, _ := st.LoadWebhook(false); ok {
		t.Error("the address is still there after forget")
	}
	if err := st.ForgetWebhook(); err != nil {
		t.Errorf("forget with nothing saved: %v", err)
	}
}

func TestRunLogLastSent(t *testing.T) {
	st := Store{Dir: t.TempDir()}
	when := time.Date(2026, 12, 6, 14, 5, 0, 0, time.UTC)
	entries := []RunEntry{
		{Time: when, What: "list", Invoices: 3, Fingerprint: "aaaa1111aaaa1111", OK: true},
		{Time: when, What: "list", Invoices: 2, Fingerprint: "bbbb2222bbbb2222", OK: false, Note: "The chat service refused the message (code 500)."},
		{Time: when, What: "test", Invoices: 0, Fingerprint: "cccc3333cccc3333", OK: true},
	}
	for _, e := range entries {
		if err := st.AppendRun(e); err != nil {
			t.Fatalf("AppendRun: %v", err)
		}
	}
	at, sent, err := st.LastSent("aaaa1111aaaa1111")
	if err != nil || !sent || !at.Equal(when) {
		t.Errorf("worked list: %v, %v, %v, want sent at %v", at, sent, err, when)
	}
	if _, sent, _ := st.LastSent("bbbb2222bbbb2222"); sent {
		t.Error("a failed send counted as sent")
	}
	if _, sent, _ := st.LastSent("cccc3333cccc3333"); sent {
		t.Error("a test message counted as a sent list")
	}
	if _, sent, _ := st.LastSent("dddd4444dddd4444"); sent {
		t.Error("a list never sent counted as sent")
	}

	raw, err := os.ReadFile(filepath.Join(st.Dir, runLogFile))
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	if len(lines) != 3 {
		t.Fatalf("run log has %d lines, want 3:\n%s", len(lines), raw)
	}
	for _, want := range []string{"3 invoices", "aaaa1111aaaa1111", "worked"} {
		if !strings.Contains(lines[0], want) {
			t.Errorf("line 1 %q does not have %q", lines[0], want)
		}
	}
	if !strings.Contains(lines[1], "failed") || !strings.Contains(lines[1], "code 500") {
		t.Errorf("line 2 %q does not say it failed and why", lines[1])
	}
}

func TestRunLogEmpty(t *testing.T) {
	st := Store{Dir: t.TempDir()}
	if _, sent, err := st.LastSent("aaaa"); sent || err != nil {
		t.Errorf("no log: sent = %v, err = %v", sent, err)
	}
}
