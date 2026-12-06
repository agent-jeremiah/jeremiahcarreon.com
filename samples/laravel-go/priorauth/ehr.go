package priorauth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"go.laravel.com/httpclient"

	"app/fakes"
	"app/fields"
)

// EHRName is the name the trace shows for the EHR.
const EHRName = "Sample EHR"

// EHRTimeout is how long the HTTP client waits for the EHR. It is short so
// the sample runs fast. A real EHR would get a few seconds.
const EHRTimeout = 250 * time.Millisecond

// ErrEHRTimedOut means the EHR gave no answer before the timeout.
var ErrEHRTimedOut = errors.New("the EHR gave no answer")

// EHR asks the EHR over HTTP, with Laravel's HTTP client. The client
// waits a set time for an answer. If none comes, that is a timeout, and
// Patient says so with ErrEHRTimedOut. It never hands back an empty record.
type EHR struct {
	transport http.RoundTripper
}

// NewEHR builds the client. transport is the fake EHR in this sample.
func NewEHR(transport http.RoundTripper) EHR {
	return EHR{transport: transport}
}

// Client is the HTTP client the EHR is asked with.
func (e EHR) Client() *httpclient.Client {
	return httpclient.BaseURL("http://" + fakes.EHRHost).
		Timeout(EHRTimeout).
		AcceptJSON().
		Transport(e.transport)
}

// Patient asks for the patient's record.
func (e EHR) Patient(ctx context.Context, member string) (fields.List, error) {
	res, err := e.Client().Get(ctx, "/patients/"+url.PathEscape(member))
	var noAnswer *httpclient.ConnectionError
	if errors.As(err, &noAnswer) && noAnswer.Timeout() {
		return nil, fmt.Errorf("%w: %w", ErrEHRTimedOut, err)
	}
	if err != nil {
		return nil, err
	}
	if res.Status == http.StatusNotFound {
		return nil, fmt.Errorf("the EHR has no patient %s", member)
	}
	if !res.Successful() {
		return nil, fmt.Errorf("the EHR answered with status %d", res.Status)
	}

	var record fields.List
	if err := json.Unmarshal(res.Body, &record); err != nil {
		return nil, err
	}

	return record, nil
}
