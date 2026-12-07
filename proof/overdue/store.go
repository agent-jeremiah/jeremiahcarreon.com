package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	webhookFile = "webhook.json"
	runLogFile  = "run-log.txt"
)

// Store keeps the two files the program writes, in the person's own config
// folder: the chat address and the run log.
type Store struct {
	Dir string
}

// ensureDir makes the folder readable by this person alone. It also tightens
// a folder that already exists with looser rights.
func (s Store) ensureDir() error {
	if err := os.MkdirAll(s.Dir, 0o700); err != nil {
		return err
	}
	return os.Chmod(s.Dir, 0o700)
}

type savedWebhook struct {
	Kind Kind   `json:"kind"`
	URL  string `json:"url"`
}

// SaveWebhook writes the address to a file only this person can read (0600).
// It writes a new file and renames it into place, so a crash never leaves
// half a file and an old file with looser rights is replaced.
func (s Store) SaveWebhook(w Webhook) error {
	if err := s.ensureDir(); err != nil {
		return errors.New("Could not make the settings folder.")
	}
	data, err := json.Marshal(savedWebhook{w.Kind, w.URL})
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(s.Dir, ".webhook-*.tmp") // CreateTemp makes it 0600
	if err != nil {
		return errors.New("Could not save the chat address.")
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return errors.New("Could not save the chat address.")
	}
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return errors.New("Could not save the chat address.")
	}
	if err := tmp.Close(); err != nil {
		return errors.New("Could not save the chat address.")
	}
	if err := os.Rename(tmp.Name(), filepath.Join(s.Dir, webhookFile)); err != nil {
		return errors.New("Could not save the chat address.")
	}
	return nil
}

// LoadWebhook reads the saved address and checks it again, in case the file
// was edited by hand.
func (s Store) LoadWebhook(allowLoopback bool) (Webhook, bool, error) {
	data, err := os.ReadFile(filepath.Join(s.Dir, webhookFile))
	if errors.Is(err, fs.ErrNotExist) {
		return Webhook{}, false, nil
	}
	if err != nil {
		return Webhook{}, false, errors.New("Could not read the saved chat address.")
	}
	var sw savedWebhook
	if err := json.Unmarshal(data, &sw); err != nil {
		return Webhook{}, false, errors.New("The saved chat address could not be read. Paste it again.")
	}
	w, err := ParseWebhook(sw.URL, allowLoopback)
	if err != nil {
		return Webhook{}, false, errors.New("The saved chat address is not one this program can use. Paste it again.")
	}
	return w, true, nil
}

// ForgetWebhook deletes the saved address.
func (s Store) ForgetWebhook() error {
	err := os.Remove(filepath.Join(s.Dir, webhookFile))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return errors.New("Could not delete the saved chat address.")
	}
	return nil
}

// RunEntry is one line of the run log. It has no field for the address, so
// the address cannot end up there.
type RunEntry struct {
	Time        time.Time
	What        string // "list" or "test"
	Invoices    int
	Fingerprint string
	OK          bool
	Note        string // why it failed, from Sender, which never names the address
}

// AppendRun adds one line to the run log. The fields are separated by tabs:
// time, what, how many invoices, the fingerprint, and whether it worked.
func (s Store) AppendRun(e RunEntry) error {
	if err := s.ensureDir(); err != nil {
		return err
	}
	f, err := os.OpenFile(filepath.Join(s.Dir, runLogFile), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	result := "worked"
	if !e.OK {
		result = "failed: " + e.Note
	}
	count := fmt.Sprintf("%d invoices", e.Invoices)
	if e.Invoices == 1 {
		count = "1 invoice"
	}
	fields := []string{e.Time.Format(time.RFC3339), e.What, count, "fingerprint " + e.Fingerprint, result}
	for i, v := range fields {
		fields[i] = strings.NewReplacer("\t", " ", "\n", " ", "\r", " ").Replace(v)
	}
	if _, err := f.WriteString(strings.Join(fields, "\t") + "\n"); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// LastSent says when a list with this fingerprint was last sent and worked.
func (s Store) LastSent(fingerprint string) (time.Time, bool, error) {
	f, err := os.Open(filepath.Join(s.Dir, runLogFile))
	if errors.Is(err, fs.ErrNotExist) {
		return time.Time{}, false, nil
	}
	if err != nil {
		return time.Time{}, false, err
	}
	defer f.Close()
	var last time.Time
	found := false
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		p := strings.Split(sc.Text(), "\t")
		if len(p) != 5 || p[1] != "list" || p[3] != "fingerprint "+fingerprint || p[4] != "worked" {
			continue
		}
		t, err := time.Parse(time.RFC3339, p[0])
		if err != nil {
			continue
		}
		if !found || t.After(last) {
			last, found = t, true
		}
	}
	return last, found, sc.Err()
}
