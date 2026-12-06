// Package fakes holds the fakes for everything that would leave the
// machine: the EHR, the three ways to send a letter, and the alert outbox.
package fakes

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"path"
	"sync"

	"app/data"
	"app/fields"
)

// EHRHost is the fake EHR's address. The .test domain never resolves.
const EHRHost = "ehr.sample.test"

// ErrStray refuses a request to anywhere but the fake EHR.
var ErrStray = errors.New("fakes: a request that reaches no fake is refused")

// EHR is the fake EHR at the other end of the HTTP client. It sits where
// the network would be, as the client's transport, and answers from
// data/ehr.json. It can be told to give no answer, or to leave a field
// out of the record.
//
// When it gives no answer, it truly gives none: it waits until the
// client gives up. So "no answer" is the HTTP client's own timeout.
type EHR struct {
	mu           sync.Mutex
	noAnswerNext bool
	noAnswerEver bool
	leaveOut     string
	asked        int
}

// AnswerNormally answers every request from the file again.
func (e *EHR) AnswerNormally() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.noAnswerNext, e.noAnswerEver, e.leaveOut = false, false, ""
}

// GiveNoAnswerOnFirstTry gives no answer to the next request only.
func (e *EHR) GiveNoAnswerOnFirstTry() { e.mu.Lock(); e.noAnswerNext = true; e.mu.Unlock() }

// GiveNoAnswerEver gives no answer to any request, as if the EHR were down.
func (e *EHR) GiveNoAnswerEver() { e.mu.Lock(); e.noAnswerEver = true; e.mu.Unlock() }

// LeaveOut leaves this field out of every record.
func (e *EHR) LeaveOut(field string) { e.mu.Lock(); e.leaveOut = field; e.mu.Unlock() }

// Asked is how many requests reached the fake EHR.
func (e *EHR) Asked() int { e.mu.Lock(); defer e.mu.Unlock(); return e.asked }

// RoundTrip answers one request, the way a transport does.
func (e *EHR) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.URL.Host != EHRHost {
		return nil, ErrStray
	}

	e.mu.Lock()
	e.asked++
	silent := e.noAnswerEver || e.noAnswerNext
	e.noAnswerNext = false
	leaveOut := e.leaveOut
	e.mu.Unlock()

	if silent {
		<-r.Context().Done()

		return nil, r.Context().Err()
	}

	member, err := url.PathUnescape(path.Base(r.URL.Path))
	if err != nil {
		return nil, err
	}
	record, ok, err := patient(member)
	if err != nil {
		return nil, err
	}
	if !ok {
		return respond(r, http.StatusNotFound, []byte(`{"message":"No such patient."}`)), nil
	}
	if leaveOut != "" {
		record = record.Without(leaveOut)
	}
	body, err := json.Marshal(record)
	if err != nil {
		return nil, err
	}

	return respond(r, http.StatusOK, body), nil
}

func patient(member string) (fields.List, bool, error) {
	var file struct {
		Patients map[string]fields.List `json:"patients"`
	}
	if err := json.Unmarshal(data.EHR, &file); err != nil {
		return nil, false, err
	}
	record, ok := file.Patients[member]

	return record, ok, nil
}

func respond(r *http.Request, status int, body []byte) *http.Response {
	return &http.Response{
		StatusCode: status,
		Status:     http.StatusText(status),
		Header:     http.Header{"Content-Type": {"application/json"}},
		Body:       io.NopCloser(bytes.NewReader(body)),
		Request:    r,
	}
}
